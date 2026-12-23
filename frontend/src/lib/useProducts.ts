import { useEffect, useState } from "react"
import { changesMade } from "./api"
import { fetchCatalog, fetchProduct, ServerDownError } from "./products"
import type { Catalog, Product } from "./products"

export const DOWN_TITLE = "We'll be back shortly";
export const DOWN_MESSAGE = "The shop is taking a short break. Please try again in a little while.";

// Moving between the homepage and the shop reuses the list for a minute
// instead of asking the server again each time.
const FRESH_FOR_MS = 60_000;
let cached: { at: number; changes: number; request: Promise<Catalog> } | null = null;

export function loadCatalog() {
    if (!cached || Date.now() - cached.at > FRESH_FOR_MS || cached.changes !== changesMade()) {
        const request = fetchCatalog();
        cached = { at: Date.now(), changes: changesMade(), request };
        // A failed request mustn't be reused: the next page gets a fresh try.
        request.catch(() => { if (cached?.request === request) cached = null; });
    }
    return cached.request;
}

// One product, from the list when it's there: no second wait for something the
// visitor just saw in the shop. Null when there's no such product.
export async function loadProduct(slug: string): Promise<Product | null> {
    const { products } = await loadCatalog();
    return products.find((product) => product.slug === slug) ?? fetchProduct(slug);
}

export function useProducts() {
    const [catalog, setCatalog] = useState<Catalog | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [down, setDown] = useState(false);

    useEffect(() => {
        let live = true;
        loadCatalog()
            .then((found) => { if (live) setCatalog(found); })
            .catch((err) => {
                if (!live) return;
                if (err instanceof ServerDownError) {
                    setDown(true);
                    setError(DOWN_MESSAGE);
                } else {
                    setError("We couldn't load the collection. Check your connection and try again.");
                }
            });
        return () => { live = false; };
    }, []);

    return { products: catalog?.products ?? null, offers: catalog?.offers ?? [], error, down };
}
