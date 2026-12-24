import { isSoldOut } from "../lib/products"
import type { Product } from "../lib/products"
import { sectionTitleClass } from "../lib/styles"
import { ProductGrid } from "./ProductCard"

// Other pieces to look at, different categories first (a combo needs a mix).
// Always the same order for the same pieces, so nothing jumps about.
export function Suggestions({ title, beside, products }: { title: string; beside: Product[]; products: Product[] }) {
    const others = products.filter((p) => !beside.some((b) => b.id === p.id) && !isSoldOut(p));
    const sameKind = (p: Product) => beside.some((b) => b.categoryId === p.categoryId);
    const picks = [...others.filter((p) => !sameKind(p)), ...others.filter(sameKind)].slice(0, 4);
    if (picks.length === 0) return null;

    return (
        // Two by two on phones; one row of three on wide screens.
        <section className="mt-16 sm:mt-20 lg:[&_a:nth-child(4)]:hidden" aria-labelledby="goes-with">
            <h2 id="goes-with" className={`mb-8 ${sectionTitleClass}`}>{title}</h2>
            <ProductGrid products={picks} eager={false} />
        </section>
    );
}
