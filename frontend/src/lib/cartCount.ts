import { useSyncExternalStore } from "react"

// The header shows how many items are in the cart. Anything that changes the
// cart announces it, and the header counts again.
const CART_CHANGED = "mellora:cart-changed";

export function announceCartChange() {
    noteCount(null);
    window.dispatchEvent(new Event(CART_CHANGED));
}

export function onCartChange(listener: () => void) {
    window.addEventListener(CART_CHANGED, listener);
    // The guest cart lives in localStorage, so another tab can change it too.
    window.addEventListener("storage", listener);
    return () => {
        window.removeEventListener(CART_CHANGED, listener);
        window.removeEventListener("storage", listener);
    };
}

// The number the header last counted, for pages that want it without asking
// the server again. Null from a change until the header has counted it.
let counted: number | null = null;
const watchers = new Set<() => void>();

export function noteCount(count: number | null) {
    counted = count;
    watchers.forEach((tell) => tell());
}

const watch = (tell: () => void) => {
    watchers.add(tell);
    return () => { watchers.delete(tell); };
};

export const useCounted = () => useSyncExternalStore(watch, () => counted);
