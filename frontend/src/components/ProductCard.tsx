import { Link } from "react-router-dom"
import type { Product } from "../lib/products"
import { bySize, isSoldOut } from "../lib/products"
import { formatPrice, percentOff } from "../lib/format"
import { sized, srcSet } from "../lib/images"
import { badgeClass } from "../lib/styles"
import { Skeleton } from "./ui"

const GRID = "grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-3 lg:gap-x-8";
const SIZES = "(min-width: 1024px) 30vw, 50vw";

export function ProductGrid({ products, eager = true }: { products: Product[]; eager?: boolean }) {
    return (
        <div className={GRID}>
            {products.map((product, i) => <ProductCard key={product.id} product={product} eager={eager && i < 2} />)}
        </div>
    );
}

export function ProductGridSkeleton({ count = 3 }: { count?: number }) {
    return (
        <div className={GRID}>
            {Array.from({ length: count }, (_, i) => (
                <div key={i}>
                    <Skeleton className="aspect-[3/4]" />
                    <Skeleton className="mt-4 h-5 w-3/4" />
                    <Skeleton className="mt-2 h-4 w-1/3" />
                    <Skeleton className="mt-2 h-3 w-1/4" />
                </div>
            ))}
        </div>
    );
}

// A photo, the name and the price. On a computer, hovering shows the second photo.
function ProductCard({ product, eager }: { product: Product; eager: boolean }) {
    const soldOut = isSoldOut(product);
    const off = percentOff(product.basePrice, product.compareAtPrice);
    const [first, second] = product.images;
    const sizes = [...new Set(bySize(product.variants).filter((v) => v.stockQuantity > 0).map((v) => v.size))];

    return (
        <Link to={`/products/${product.slug}`} className="group block">
            <div className="relative isolate aspect-[3/4] overflow-hidden rounded-card bg-sand">
                {first && (
                    <img src={sized(first, 600)} srcSet={srcSet(first, [300, 450, 600, 900])} sizes={SIZES}
                        alt={product.name} loading={eager ? "eager" : "lazy"}
                        className="absolute inset-0 size-full object-cover object-[50%_30%] transition-transform duration-700 group-hover:scale-[1.03]" />
                )}
                {second && (
                    <img src={sized(second, 600)} srcSet={srcSet(second, [300, 450, 600, 900])} sizes={SIZES}
                        alt="" aria-hidden="true" loading="lazy"
                        className="absolute inset-0 hidden size-full object-cover object-[50%_30%] opacity-0 transition-opacity duration-500 group-hover:opacity-100 sm:block" />
                )}
                {(soldOut || off > 0) && (
                    <span className={`absolute top-3 left-3 ${badgeClass} ${soldOut ? "bg-ink text-ivory" : "bg-ivory text-plum"}`}>
                        {soldOut ? "Sold out" : `${off}% off`}
                    </span>
                )}
            </div>
            <h3 className="mt-4 font-serif text-lg leading-snug sm:text-xl">{product.name}</h3>
            <p className="mt-1 text-sm">
                {formatPrice(product.basePrice)}
                {product.compareAtPrice && product.compareAtPrice > product.basePrice && (
                    <span className="ml-2 text-muted line-through">{formatPrice(product.compareAtPrice)}</span>
                )}
            </p>
            {sizes.length > 0 && (
                <p className="mt-1 text-xs text-muted"><span className="sr-only">Sizes: </span>{sizes.join(" · ")}</p>
            )}
        </Link>
    );
}
