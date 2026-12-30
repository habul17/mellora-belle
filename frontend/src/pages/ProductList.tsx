import { useEffect, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { Container, ErrorState, PageHeader, SlowHint } from "../components/ui"
import { ProductGrid, ProductGridSkeleton } from "../components/ProductCard"
import { SearchIcon } from "../components/icons"
import { useProducts } from "../lib/useProducts"
import { isSoldOut } from "../lib/products"
import { matches } from "../lib/search"
import { usePageTitle } from "../lib/usePageTitle"
import { inputClass, linkClass, pageTopClass, selectClass } from "../lib/styles"

function ProductList() {
    usePageTitle("Shop all");
    const { products, error } = useProducts();
    // The search, sort and category are in the address, so Back from a product
    // returns to them and they can be linked to (/shop?category=co-ord-set).
    const [params, setParams] = useSearchParams();
    const sortOrder = params.get("sort") ?? "";
    const query = params.get("q") ?? "";
    // What's in the box, which the address follows once the typing pauses.
    const [searchTerm, setSearchTerm] = useState(query);
    const [lastQuery, setLastQuery] = useState(query);
    const [written, setWritten] = useState(query);
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    useEffect(() => () => clearTimeout(timer.current), []);

    // The address changed some other way (Back, or the Shop link): follow it.
    if (query !== lastQuery) {
        setLastQuery(query);
        if (query !== written) {
            setWritten(query);
            setSearchTerm(query);
        }
    }

    // An empty value takes it out of the address.
    function write(changes: { q?: string; sort?: string; category?: string }) {
        clearTimeout(timer.current);
        const next = new URLSearchParams(window.location.search);
        for (const [key, value] of Object.entries({ q: searchTerm, ...changes })) {
            if (value) next.set(key, value);
            else next.delete(key);
        }
        setWritten(changes.q ?? searchTerm);
        setParams(next, { replace: true });
    }

    function search(term: string) {
        setSearchTerm(term);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => write({ q: term }), 300);
    }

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
        <>
            <Container className={pageTopClass}>
                <PageHeader eyebrow="Mellora Belle" title="Shop all">
                    <p>Designer kurthis and co-ord sets in bold floral prints.</p>
                </PageHeader>

                <div className="mb-8 flex flex-col gap-3 border-y border-stone py-4 sm:flex-row sm:items-center sm:justify-between">
                    <label className="relative block sm:w-72">
                        <span className="sr-only">Search products</span>
                        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" width={18} height={18} />
                        <input type="search" placeholder="Search" value={searchTerm}
                            onChange={(e) => search(e.target.value)} onBlur={() => { if (searchTerm !== query) write({}); }} className={`${inputClass} pl-10`} />
                    </label>
                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                        {products && (
                            <p className="text-sm text-muted">{shown.length} {shown.length === 1 ? "piece" : "pieces"}</p>
                        )}
                        <label className="flex items-center gap-2 text-sm">
                            <span className="text-muted">Sort</span>
                            <select value={sortOrder} onChange={(e) => write({ sort: e.target.value })}
                                className={`${selectClass} w-auto`}>
                                <option value="">Featured</option>
                                <option value="price-asc">Price: low to high</option>
                                <option value="price-desc">Price: high to low</option>
                            </select>
                        </label>
                    </div>
                </div>

                {categories.length > 1 && (
                    <div className="-mt-2 mb-8 flex flex-wrap gap-2" role="group" aria-label="Category">
                        {[[null, "All"] as const, ...categories].map(([slug, name]) => (
                            <button key={slug ?? "all"} type="button" aria-pressed={slug === category}
                                onClick={() => write({ category: slug ?? "" })}
                                className={`min-h-11 rounded-box border px-4 text-sm transition-colors ${slug === category ? "border-ink bg-ink text-ivory" : "border-stone bg-white hover:border-ink"}`}>
                                {name}
                            </button>
                        ))}
                    </div>
                )}

                <h2 className="sr-only">Pieces</h2>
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
                            <button type="button" className={linkClass} onClick={() => { setSearchTerm(""); write({ q: "", category: "" }); }}>see everything</button>.
                        </p>
                    </div>
                ) : (
                    <ProductGrid products={shown} />
                )}
            </Container>
        </>
    );
}

export default ProductList
