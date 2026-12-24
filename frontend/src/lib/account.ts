import { API, authFetch, getToken, saveToken } from "./api"
import { getGuestCart, saveGuestCart } from "./guestCart"
import type { GuestCartItem } from "./guestCart"

// Where to go after logging in. Only paths on this site: "?from=https://..."
// (or "//evil.com", which browsers read as another site) must not turn our
// login page into a link that forwards people somewhere else.
export function safeRedirect(from: string | null) {
    if (!from?.startsWith("/")) return "/";
    try {
        // Read the way the browser will read it: tabs and backslashes can turn
        // what looks like a path into another site's address.
        const url = new URL(from, window.location.origin);
        return url.origin === window.location.origin && !url.pathname.startsWith("//") ? url.pathname + url.search + url.hash : "/";
    } catch {
        return "/";
    }
}

// Used by both the customer and the admin login.
export async function finishLogin(accessToken: string) {
    saveToken(accessToken);
    await mergeGuestCart(accessToken);
}

// Moves what a visitor added before logging in into their account cart.
// Items the server refuses (sold out, switched off, over the limit) are
// dropped and listed once on the next cart or checkout page, rather than left
// in the browser where a logged-in customer would never see them. Items that
// didn't get through (the connection dropped, the server had a fault) stay, and
// the cart and checkout pages try them again.
async function mergeGuestCart(token: string) {
    const guestItems = getGuestCart();
    if (guestItems.length === 0) return;

    const unsent: GuestCartItem[] = [];
    const refused: string[] = [];

    for (const item of guestItems) {
        try {
            const response = await fetch(`${API}/cart/items`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`,
                },
                body: JSON.stringify({ variantId: item.variantId, quantity: item.quantity }),
            });

            // Not an answer about the item: a fault, too many tries, or an old login.
            if (response.status >= 500 || response.status === 429 || response.status === 401) {
                unsent.push(item);
                continue;
            }

            const data = await response.json();

            if (data.error) {
                refused.push(`${item.productName} (size ${item.size}): ${data.error}`);
            }
        } catch {
            unsent.push(item);
        }
    }

    saveGuestCart(unsent);
    if (refused.length > 0) saveMergeNotice(refused);
}

let merging: Promise<void> | null = null;

// What the merge at login couldn't send. Two pages asking at once share one try,
// so nothing is added twice.
export function mergeLeftovers() {
    if (!getToken() || getGuestCart().length === 0) return Promise.resolve();
    merging ??= sendLeftovers().finally(() => { merging = null; });
    return merging;
}

async function sendLeftovers() {
    // Through authFetch, which renews an old login first.
    const { cart } = await authFetch("/cart");
    if (!cart) return;

    // Some may have been saved with only the reply lost: adding those again
    // would double them just before paying.
    const saved = new Map<string, number>(cart.items.map((item: { variantId: string; quantity: number }) => [item.variantId, item.quantity]));
    saveGuestCart(getGuestCart().filter((item) => (saved.get(item.variantId) ?? 0) < item.quantity));
    await mergeGuestCart(getToken()!);
}

const MERGE_NOTICE = "cartMergeNotice";

function saveMergeNotice(lines: string[]) {
    try {
        sessionStorage.setItem(MERGE_NOTICE, JSON.stringify(lines));
    } catch {
        // Storage blocked: the items are simply not added, as before.
    }
}

export function readMergeNotice(): string[] {
    try {
        const lines = JSON.parse(sessionStorage.getItem(MERGE_NOTICE) ?? "[]");
        return Array.isArray(lines) ? lines.filter((l) => typeof l === "string") : [];
    } catch {
        return [];
    }
}

export function clearMergeNotice() {
    try {
        sessionStorage.removeItem(MERGE_NOTICE);
    } catch {
        // Nothing to clear.
    }
}
