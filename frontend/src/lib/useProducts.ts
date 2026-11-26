import { useEffect, useState } from "react"
import { fetchProducts, ServerDownError } from "./products"
import type { Product } from "./products"

// Moving between the homepage and the shop reuses the list for a minute
// instead of asking the server again each time.
const FRESH_FOR_MS = 60_000;
let cached: { at: number; request: Promise<Product[]> } | null = null;

function loadProducts() {
    if (!cached || Date.now() - cached.at > FRESH_FOR_MS) {
        const request = fetchProducts();
        cached = { at: Date.now(), request };
        // A failed request mustn't be reused: the next page gets a fresh try.
        request.catch(() => { if (cached?.request === request) cached = null; });
    }
    return cached.request;
}

export function useProducts() {
    const [products, setProducts] = useState<Product[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [down, setDown] = useState(false);

    useEffect(() => {
        let live = true;
        loadProducts()
            .then((list) => { if (live) setProducts(list); })
            .catch((err) => {
                if (!live) return;
                if (err instanceof ServerDownError) {
                    setDown(true);
                    setError("The shop is taking a short break. Please try again in a little while.");
                } else {
                    setError("We couldn't load the collection. Check your connection and try again.");
                }
            });
        return () => { live = false; };
    }, []);

    return { products, error, down };
}
