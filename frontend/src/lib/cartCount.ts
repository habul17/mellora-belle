import { useSyncExternalStore } from "react"

// The header asks what's in the cart, for its count. Anything that changes the
// cart announces it, and the header asks again.
const CART_CHANGED = "mellora:cart-changed";

export type InCart = { variantId: string; quantity: number };

export function announceCartChange() {
    counted = null;
    tellWatchers();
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

export const countOf = (items: InCart[]) => items.reduce((sum, item) => sum + item.quantity, 0);

// What the header last found, for pages that want it without asking the server
// again. The count is null from a change until the header has counted it; the
// items stay as they were until then, so nothing showing them blinks.
let counted: number | null = null;
let items: InCart[] = [];
const watchers = new Set<() => void>();
const tellWatchers = () => watchers.forEach((tell) => tell());

export function noteCart(found: InCart[]) {
    counted = countOf(found);
    items = found;
    tellWatchers();
}

const watch = (tell: () => void) => {
    watchers.add(tell);
    return () => { watchers.delete(tell); };
};

export const useCounted = () => useSyncExternalStore(watch, () => counted);
export const useInCart = () => useSyncExternalStore(watch, () => items);
