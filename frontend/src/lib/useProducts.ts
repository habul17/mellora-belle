import { useEffect, useState, useSyncExternalStore } from "react"
import { changesMade, DOWN_MESSAGE, ServerDownError } from "./api"
import { fetchCatalog, fetchProduct } from "./products"
import type { Catalog, Product } from "./products"

// Moving between the homepage and the shop reuses the list for a minute
// instead of asking the server again each time.
const FRESH_FOR_MS = 60_000;
// The last list that arrived. Shown at once while a newer one loads, so going
// back to the shop never blinks or loses the visitor's place.
let latest: Catalog | null = null;
const watching = new Set<() => void>();
let cached: { at: number; changes: number; request: Promise<Catalog> } | null = null;

export function loadCatalog() {
    if (!cached || Date.now() - cached.at > FRESH_FOR_MS || cached.changes !== changesMade()) {
        const request = fetchCatalog();
        cached = { at: Date.now(), changes: changesMade(), request };
        // A failed request mustn't be reused: the next page gets a fresh try.
        request.then((found) => { latest = found; watching.forEach((tell) => tell()); }, () => { /* told below */ });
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

export const seenProduct = (slug: string | undefined) => latest?.products.find((product) => product.slug === slug);

// One product, from the list when it's there: no second wait for something the
// visitor just saw in the shop. Null when there's no such product.
export async function loadProduct(slug: string): Promise<Product | null> {
    const { products } = await loadCatalog();
    return products.find((product) => product.slug === slug) ?? fetchProduct(slug);
}

// `again`: when this changes, look for a newer list (for something that stays
// on screen from page to page).
export function useProducts(again = "") {
    const [catalog, setCatalog] = useState(latest);
    const [error, setError] = useState<string | null>(null);
    const [down, setDown] = useState(false);

    useEffect(() => {
        let live = true;
        loadCatalog()
            .then((found) => { if (live) setCatalog(found); })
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
