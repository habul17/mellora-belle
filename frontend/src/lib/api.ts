import { addressDraft, codeSentTo, paymentOpened, productForm } from "./resume"

// Every authenticated request goes through here, so there is exactly one
// place that knows how to attach a token and what to do when one is rejected.

export const API = import.meta.env.VITE_API_URL;

// The API refuses to touch the session cookie without this header. Other
// sites can't send it (the browser asks the API first, and the API only
// allows this site), so they can't use or end a visitor's session.
const SESSION_HEADERS = { "X-Requested-With": "mellora-belle" };

export function getToken() {
    const token = localStorage.getItem("accessToken");

    // A bad login used to save the literal string "undefined", which is
    // truthy and so looked like a valid session forever. Treat those as
    // logged out so an affected browser recovers on its own.
    if (!token || token === "undefined" || token === "null") return null;

    return token;
}

// The login ran out while this page was open. Whichever request finds out first
// clears it, and the login page can then still say why they're there. Kept in the
// tab, since that request may belong to the page they were just leaving.
export function sessionEnded() {
    try { return sessionStorage.getItem("sessionEnded") !== null; } catch { return false; }
}

function noteEnded(ended: boolean) {
    try {
        if (ended) sessionStorage.setItem("sessionEnded", "1");
        else sessionStorage.removeItem("sessionEnded");
    } catch { /* storage blocked */ }
}

export function saveToken(token: string) {
    noteEnded(false);
    localStorage.setItem("accessToken", token);
}

export function clearToken() {
    localStorage.removeItem("accessToken");
}

// The shop's server answered, but with a fault (say its database is down), as
// opposed to the visitor's own connection failing.
export class ServerDownError extends Error {}

export const DOWN_TITLE = "We'll be back shortly";
// The server's own words (SHOP_DOWN in backend/src/lib/databaseDown.ts).
export const DOWN_MESSAGE = "The shop is taking a short break. Please try again in a little while.";

// What to tell a visitor whose request failed: the shop's fault or theirs.
export function failureMessage(err: unknown, otherwise = "We couldn't reach the shop. Check your connection and try again.") {
    return err instanceof ServerDownError || (err instanceof Error && err.message === DOWN_MESSAGE) ? DOWN_MESSAGE : otherwise;
}

let refreshing: Promise<string | null> | null = null;

// Access tokens last 15 minutes. The login also left an httpOnly cookie that
// can be traded for a new one. Null means the login has ended; if the shop
// can't be reached this throws instead, so a dropped connection never logs
// anyone out. Requests that hit an expired token at the same
// moment share one refresh instead of each starting their own.
export function refreshAccessToken() {
    if (!refreshing) {
        refreshing = fetch(`${API}/auth/refresh`, {
            method: "POST",
            credentials: "include",
            headers: SESSION_HEADERS,
        })
            .then(async (response) => {
                if (response.status === 401) return null;
                if (response.status === 503) throw new ServerDownError(DOWN_MESSAGE);
                if (!response.ok) throw new Error("Could not refresh the login");
                const data = await response.json();
                saveToken(data.accessToken);
                return data.accessToken as string;
            })
            .finally(() => { refreshing = null; });
    }
    return refreshing;
}

function tokenData(): { userId?: string; role?: string } {
    try {
        const payload = getToken()!.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/");
        return JSON.parse(atob(payload));
    } catch {
        return {};
    }
}

// Whether the person logged in runs the shop. Only decides which links show:
// the server checks for itself on every admin request.
export const isAdmin = () => tokenData().role === "ADMIN";

export const loggedInUserId = () => tokenData().userId ?? "";

export async function logOut() {
    try {
        await fetch(`${API}/auth/logout`, {
            method: "POST",
            credentials: "include",
            headers: SESSION_HEADERS,
        });
    } catch {
        // Offline or the API is down. The token below is cleared either way,
        // and the cookie expires on its own.
    }
    clearToken();
    noteEnded(false);
    paymentOpened.clear();
    addressDraft.clear();
    codeSentTo.clear();
    productForm.clear();
}

// Goes up with every change made through this tab, so the saved product list
// knows it may be out of date (see useProducts.ts).
let changes = 0;
export const changesMade = () => changes;

function send(path: string, options: RequestInit) {
    if (options.method && options.method !== "GET") changes++;
    return fetch(`${API}${path}`, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...options.headers,
            "Authorization": `Bearer ${getToken()}`,
        },
    });
}

// For requests the visitor didn't ask for (the header's cart count): when the
// session has ended, answer null rather than sending them to the login page.
export async function authFetchQuiet(path: string) {
    let response = await send(path, {});

    if (response.status === 401 && await refreshAccessToken()) {
        response = await send(path, {});
    }

    if (response.status === 401) {
        noteEnded(true);
        clearToken();
        return null;
    }

    return response.json();
}

export async function authFetch(path: string, options: RequestInit = {}) {
    return (await authResponse(path, options)).json();
}

// Saves a file from the server on the visitor's device.
export async function authDownload(path: string, fileName: string) {
    const response = await authResponse(path);
    if (!response.ok) throw new Error("The download failed");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await response.blob());
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

async function authResponse(path: string, options: RequestInit = {}) {
    let response = await send(path, options);

    // Expired access token: get a new one from the cookie and try once more.
    if (response.status === 401 && await refreshAccessToken()) {
        response = await send(path, options);
    }

    if (response.status === 401) {
        noteEnded(true);
        clearToken();

        const from = window.location.pathname + window.location.search;
        const loginPage = from.startsWith("/admin") ? "/admin/login" : "/login";
        window.location.href = `${loginPage}?expired=1&from=${encodeURIComponent(from)}`;

        // The browser is navigating away. Never resolve, so the caller does
        // not carry on rendering an error the user will never get to read.
        return new Promise<never>(() => { });
    }

    return response;
}
