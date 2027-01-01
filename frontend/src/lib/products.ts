// The shape GET /products and GET /products/:slug send back.
import { API, ServerDownError } from "./api"
import type { Offer } from "./offers"

export type Variant = {
    id: string;
    size: string;
    color: string;
    sku: string;
    stockQuantity: number;
    priceOverride: number | null;
};

export type Product = {
    id: string;
    name: string;
    slug: string;
    description: string;
    // Plain text, one entry per line (see lib/productInfo.ts).
    details: string;
    sizeChart: string;
    care: string;
    basePrice: number;
    compareAtPrice: number | null;
    images: string[];
    categoryId: string;
    category: { name: string; slug: string } | null;
    variants: Variant[];
};

const SIZE_ORDER = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"];

// The database returns sizes in whatever order they were added (XL, M, L...).
export function bySize(variants: Variant[]) {
    const rank = (size: string) => {
        const i = SIZE_ORDER.indexOf(size);
        return i === -1 ? SIZE_ORDER.length : i;
    };
    return [...variants].sort((a, b) => rank(a.size) - rank(b.size));
}

export function isSoldOut(product: Product) {
    return product.variants.every((v) => v.stockQuantity <= 0);
}

// A server from before these fields existed (mid-deploy) sends none.
function withText(product: Product): Product {
    return { ...product, details: product.details ?? "", sizeChart: product.sizeChart ?? "", care: product.care ?? "" };
}

export type Catalog = { products: Product[]; offers: Offer[] };

export async function fetchCatalog(): Promise<Catalog> {
    const response = await fetch(`${API}/products`);
    if (response.status >= 500) throw new ServerDownError("The shop is down");
    const data = await response.json();
    if (!Array.isArray(data.products)) throw new Error(data.error ?? "Could not load products");
    return { products: data.products.map(withText), offers: data.offers ?? [] };
}

// The products as they were when this version of the site was published (see
// vite.config.ts). Without the coupons: one that has ended must not be promised.
export async function fetchSavedCatalog(): Promise<Catalog> {
    const data = await (await fetch("/saved-products.json")).json();
    return { products: data.products.map(withText), offers: [] };
}

// Null when there's no such product (a mistyped or old link).
export async function fetchProduct(slug: string): Promise<Product | null> {
    const response = await fetch(`${API}/products/${encodeURIComponent(slug)}`);
    if (response.status === 404) return null;
    if (response.status >= 500) throw new ServerDownError("The shop is down");
    const data = await response.json();
    if (!data.product) throw new Error(data.error ?? "Could not load this product");
    return withText(data.product);
}
