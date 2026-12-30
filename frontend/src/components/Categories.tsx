import { Link } from "react-router-dom"
import type { Product } from "../lib/products"
import { sized, srcSet } from "../lib/images"
import { eyebrowClass, sectionTitleClass } from "../lib/styles"
import { Container, Skeleton } from "./ui"

// One photo per category with something in stock, from a piece that isn't
// already at the top of the home page (`shown`) when there is one.
function categoriesOf(products: Product[], shown: string[]) {
    const found = new Map<string, { name: string; slug: string; photo: string; fresh: boolean }>();
    for (const { category, images, slug, variants } of products) {
        const photo = images[0];
        if (!category || !photo || !variants.some((v) => v.stockQuantity > 0)) continue;
        const fresh = !shown.includes(slug), before = found.get(category.slug);
        if (!before || (fresh && !before.fresh)) found.set(category.slug, { ...category, photo, fresh });
    }
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function Categories({ products, shown }: { products: Product[] | null; shown: string[] }) {
    const categories = products && categoriesOf(products, shown);
    if (categories && categories.length < 2) return null;

    return (
        <section className="pt-16 sm:pt-24" aria-labelledby="categories-title">
            <Container>
                <div className="mb-8 text-center">
                    <p className={eyebrowClass}>Shop by category</p>
                    <h2 id="categories-title" className={`mt-3 ${sectionTitleClass}`}>What are you looking for?</h2>
                </div>
                <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
                    {categories ? categories.map(({ name, slug, photo }) => (
                        <li key={slug}>
                            <Link to={`/shop?category=${slug}`} className="group block">
                                <span className="block aspect-square overflow-hidden rounded-card bg-sand">
                                    <img src={sized(photo, 600)} srcSet={srcSet(photo, [300, 450, 600])} sizes="(min-width: 1024px) 270px, 46vw" alt="" loading="lazy"
                                        className="size-full object-cover object-[50%_20%] transition-transform duration-700 group-hover:scale-[1.03]" />
                                </span>
                                <span className="mt-3 block text-center font-serif text-xl leading-snug transition-colors group-hover:text-plum">{name}</span>
                            </Link>
                        </li>
                    )) : Array.from({ length: 4 }, (_, i) => <li key={i} className="pb-10"><Skeleton className="aspect-square" /></li>)}
                </ul>
            </Container>
        </section>
    );
}
