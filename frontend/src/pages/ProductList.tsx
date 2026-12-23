import { useState } from "react"
import { useSearchParams } from "react-router-dom"
import { Container, ErrorState, PageHeader, SlowHint } from "../components/ui"
import { ProductGrid, ProductGridSkeleton } from "../components/ProductCard"
import { SearchIcon } from "../components/icons"
import { useProducts } from "../lib/useProducts"
import { isSoldOut } from "../lib/products"
import { matches } from "../lib/search"
import { usePageTitle } from "../lib/usePageTitle"
import { inputClass, linkClass } from "../lib/styles"

function ProductList() {
    usePageTitle("Shop all");
    const { products, error } = useProducts();
    const [searchTerm, setSearchTerm] = useState("");
    const [sortOrder, setSortOrder] = useState("");
    // In the address, so a category can be linked to (/shop?category=co-ord-set).
    const [params, setParams] = useSearchParams();

    if (error) return <ErrorState message={error} />;

    const categories = [...new Map((products ?? []).flatMap((p) => p.category ? [[p.category.slug, p.category.name] as const] : [])).entries()]
        .sort((a, b) => a[1].localeCompare(b[1]));
    const asked = params.get("category");
    const category = categories.some(([slug]) => slug === asked) ? asked : null;

    const shown = (products ?? [])
        .filter((product) => !category || product.category?.slug === category)
        .filter((product) => matches(product, searchTerm))
        .sort((a, b) => {
            if (sortOrder === "price-asc") return a.basePrice - b.basePrice;
            if (sortOrder === "price-desc") return b.basePrice - a.basePrice;
            // Pieces they can buy come first.
            return Number(isSoldOut(a)) - Number(isSoldOut(b));
        });

    return (
        <main>
            <Container className="pt-12 sm:pt-16">
                <PageHeader eyebrow="Mellora Belle" title="Shop all">
                    <p>Designer kurthis and co-ord sets in bold floral prints.</p>
                </PageHeader>

                <div className="mb-10 flex flex-col gap-3 border-y border-stone py-4 sm:flex-row sm:items-center sm:justify-between">
                    <label className="relative block sm:w-72">
                        <span className="sr-only">Search products</span>
                        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" width={18} height={18} />
                        <input type="search" placeholder="Search" value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)} className={`${inputClass} pl-10`} />
                    </label>
                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                        {products && (
                            <p className="text-sm text-muted">{shown.length} {shown.length === 1 ? "piece" : "pieces"}</p>
                        )}
                        <label className="flex items-center gap-2 text-sm">
                            <span className="text-muted">Sort</span>
                            <select value={sortOrder} onChange={(e) => setSortOrder(e.target.value)}
                                className={`${inputClass} w-auto py-2`}>
                                <option value="">Featured</option>
                                <option value="price-asc">Price: low to high</option>
                                <option value="price-desc">Price: high to low</option>
                            </select>
                        </label>
                    </div>
                </div>

                {categories.length > 1 && (
                    <div className="-mt-4 mb-10 flex flex-wrap gap-2" role="group" aria-label="Category">
                        {[[null, "All"] as const, ...categories].map(([slug, name]) => (
                            <button key={slug ?? "all"} type="button" aria-pressed={slug === category}
                                onClick={() => setParams(slug ? { category: slug } : {}, { replace: true })}
                                className={`border px-4 py-2 text-sm transition-colors ${slug === category ? "border-ink bg-ink text-ivory" : "border-stone bg-white hover:border-ink"}`}>
                                {name}
                            </button>
                        ))}
                    </div>
                )}

                {!products ? (
                    <>
                        <ProductGridSkeleton />
                        <SlowHint />
                    </>
                ) : shown.length === 0 ? (
                    <div className="py-16 text-center">
                        <p className="font-serif text-2xl">Nothing matches “{searchTerm.trim()}”{category && " here"}</p>
                        <p className="mt-2 text-muted">
                            Try another word, or{" "}
                            <button type="button" className={linkClass} onClick={() => { setSearchTerm(""); setParams({}, { replace: true }); }}>see everything</button>.
                        </p>
                    </div>
                ) : (
                    <ProductGrid products={shown} />
                )}
            </Container>
        </main>
    );
}

export default ProductList
