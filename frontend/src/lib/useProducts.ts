import { useEffect, useState, useSyncExternalStore } from "react"
import { changesMade, DOWN_MESSAGE, ServerDownError } from "./api"
import { fetchCatalog, fetchProduct, fetchSavedCatalog } from "./products"
import type { Catalog, Product } from "./products"

// Moving between the homepage and the shop reuses the list for a minute
// instead of asking the server again each time.
const FRESH_FOR_MS = 60_000;
// The free server can be asleep, and takes up to a minute or two to wake. After
// this long the saved list is shown, until the real one arrives.
const SLOW_MS = 2000;
// The last list that arrived. Shown at once while a newer one loads, so going
// back to the shop never blinks or loses the visitor's place.
let latest: Catalog | null = null;
const watching = new Set<() => void>();
let cached: { at: number; changes: number; request: Promise<Catalog> } | null = null;

function show(found: Catalog) {
    latest = found;
    watching.forEach((tell) => tell());
}

async function showSaved() {
    if (latest) return;
    const saved = await fetchSavedCatalog().catch(() => null);
    if (saved && !latest) show(saved);
}

export function loadCatalog() {
    if (!cached || Date.now() - cached.at > FRESH_FOR_MS || cached.changes !== changesMade()) {
        const slow = setTimeout(showSaved, SLOW_MS);
        const request = fetchCatalog()
            .catch(async (err) => { await showSaved(); throw err; })
            .finally(() => clearTimeout(slow));
        cached = { at: Date.now(), changes: changesMade(), request };
        // A failed request mustn't be reused: the next page gets a fresh try.
        request.then(show, () => { /* told below */ });
        request.catch(() => { if (cached?.request === request) cached = null; });
    }
    return cached.request;
}

// The last list, for something that can do without: it never asks the server.
export const useSeenCatalog = () => useSyncExternalStore(watch, () => latest);
function watch(tell: () => void) {
    watching.add(tell);
    return () => { watching.delete(tell); };
}

// One product, from the list when it's there: no second wait for something the
// visitor just saw in the shop. Null when there's no such product.
export async function loadProduct(slug: string): Promise<Product | null> {
    const { products } = await loadCatalog();
    return products.find((product) => product.slug === slug) ?? fetchProduct(slug);
}

// `again`: when this changes, look for a newer list (for something that stays
// on screen from page to page).
export function useProducts(again = "") {
    const catalog = useSeenCatalog();
    const [error, setError] = useState<string | null>(null);
    const [down, setDown] = useState(false);

    useEffect(() => {
        let live = true;
        loadCatalog()
            .catch((err) => {
                if (!live || latest) return;
                if (err instanceof ServerDownError) {
                    setDown(true);
                    setError(DOWN_MESSAGE);
                } else {
                    setError("We couldn't load the collection. Check your connection and try again.");
                }
            });
        return () => { live = false; };
    }, [again]);

    return { products: catalog?.products ?? null, offers: catalog?.offers ?? [], error, down };
}
