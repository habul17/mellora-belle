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

export function saveToken(token: string) {
    localStorage.setItem("accessToken", token);
}

export function clearToken() {
    localStorage.removeItem("accessToken");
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
                if (!response.ok) throw new Error("Could not refresh the login");
                const data = await response.json();
                saveToken(data.accessToken);
                return data.accessToken as string;
            })
            .finally(() => { refreshing = null; });
    }
    return refreshing;
}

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
        clearToken();

        const from = window.location.pathname;
        const loginPage = from.startsWith("/admin") ? "/admin/login" : "/login";
        window.location.href = `${loginPage}?expired=1&from=${encodeURIComponent(from)}`;

        // The browser is navigating away. Never resolve, so the caller does
        // not carry on rendering an error the user will never get to read.
        return new Promise<never>(() => { });
    }

    return response;
}
