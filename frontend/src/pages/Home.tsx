import { Link } from "react-router-dom"
import { ButtonLink, Container, ErrorState, SlowHint } from "../components/ui"
import { ProductGrid, ProductGridSkeleton } from "../components/ProductCard"
import { Categories } from "../components/Categories"
import { NewYearSky } from "../components/NewYear"
import { isGreeting } from "../lib/newYear"
import { OffersSection } from "../components/Offers"
import { Rail } from "../components/Rail"
import { ErrorBoundary } from "../components/ErrorBoundary"
import { ReelsSection } from "../components/Reels"
import { ChatIcon, LockIcon, ReturnIcon, TruckIcon } from "../components/icons"
import { possibleOffers } from "../lib/offers"
import type { Product } from "../lib/products"
import { useProducts } from "../lib/useProducts"
import { usePageTitle } from "../lib/usePageTitle"
import { sized, srcSet } from "../lib/images"
import { business, shipping } from "../lib/business"
import { badgeClass, eyebrowClass, goldEyebrowClass, sectionTitleClass } from "../lib/styles"

// Hardcoded on purpose (Phase 9): the hero shows before the server answers,
// which matters when the free server is waking up. Each photo opens its
// product, or the shop once that product is gone.
const PHOTO = "https://res.cloudinary.com/ozdnlp8w/image/upload";
const HERO = [
    { src: `${PHOTO}/v1792355057/WhatsApp_Image_2026-10-19_at_01.53.37.jpg`, name: "Pink Blossom", slug: "pink-blossom-cord-set" },
    { src: `${PHOTO}/v1787977557/IMG_6520.jpg`, name: "Ocean Bloom", slug: "ocean-bloom-designer-kurthi" },
    { src: `${PHOTO}/v1787977607/IMG_6713.jpg`, name: "Olive Aura", slug: "olive-aura-co-ordset" },
];
const STORY_PHOTO = `${PHOTO}/v1787977591/IMG_6692.jpg`;

const PROMISES = [
    { Icon: TruckIcon, title: "Ships across India", text: `Free shipping on ${shipping.freeFromItems} or more items. Dispatched within ${shipping.dispatchDays}.` },
    { Icon: ReturnIcon, title: "Arrives right", text: "Damaged or wrong item? We'll replace it, or refund you." },
    { Icon: LockIcon, title: "Secure payment", text: "UPI, cards and netbanking through Razorpay." },
    { Icon: ChatIcon, title: "Here to help", text: "Email or call us, and a real person answers." },
];

// The rail already shows every piece, so here it's a few: the ones that aren't
// among the big photos come first.
const FEATURED = 6;
function featured(products: Product[]) {
    const atTop = (product: Product) => Number(HERO.some((photo) => photo.slug === product.slug));
    return [...products].sort((a, b) => atTop(a) - atTop(b)).slice(0, FEATURED);
}

// A weak signal can lose a photo. These are the first thing anyone sees, so each
// gets a second try.
function tryAgain(photo: HTMLImageElement) {
    if (photo.dataset.again) return;
    photo.dataset.again = "true";
    setTimeout(() => { photo.srcset = `${photo.srcset}`; }, 1000);
}

function Home() {
    usePageTitle(null);
    const { products, offers, error } = useProducts();

    return (
        <>
            <section className={`relative isolate pt-10 sm:pt-16 ${isGreeting ? "pb-8 sm:pb-16" : ""}`}>
                {isGreeting && <NewYearSky />}
                <Container className={`text-center ${isGreeting ? "text-ivory" : ""}`}>
                    <p className={isGreeting ? goldEyebrowClass : eyebrowClass}>{isGreeting ? "Happy New Year" : "The first collection"}</p>
                    <h1 className="mx-auto mt-4 max-w-3xl text-5xl leading-[1.05] sm:text-6xl lg:text-7xl">
                        Designed to <em className={isGreeting ? "text-gold" : "text-plum"}>bloom</em>
                    </h1>
                    <p className={`mx-auto mt-5 max-w-xl leading-relaxed sm:text-lg ${isGreeting ? "text-ivory/80" : "text-muted"}`}>
                        Kurthis, co-ord sets and tops in bold prints, made for long days and
                        easy evenings. Shipped across India from {business.city.split(",")[0]}.
                    </p>
                    <ButtonLink to="/shop" variant={isGreeting ? "light" : "primary"} className="mt-8 focus-visible:outline-gold">Shop the collection</ButtonLink>
                </Container>

                {/* Phones swipe through the three; wider screens see them side by side. */}
                <div className="mx-auto mt-10 flex max-w-6xl snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mt-16 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-6 lg:px-8">
                    {HERO.map((photo, i) => (
                        <Link key={photo.slug} to={products && !products.some((p) => p.slug === photo.slug) ? "/shop" : `/products/${photo.slug}`}
                            className={`group relative isolate w-[78%] shrink-0 snap-center overflow-hidden rounded-card bg-sand sm:w-auto ${isGreeting ? "focus-visible:outline-gold" : ""}`}>
                            <img src={sized(photo.src, 800)} srcSet={srcSet(photo.src, [400, 600, 800, 1200])}
                                sizes="(min-width: 640px) 33vw, 78vw" alt={`${photo.name}, worn outdoors`}
                                onError={(e) => tryAgain(e.currentTarget)}
                                loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"}
                                className="aspect-[3/4] w-full object-cover object-[50%_55%] transition-transform duration-700 group-hover:scale-[1.03]" />
                            <span className={`absolute bottom-3 left-3 bg-ivory ${badgeClass}`}>
                                {photo.name}
                            </span>
                        </Link>
                    ))}
                </div>
            </section>

            {!error && <ErrorBoundary quiet><Rail products={products} /></ErrorBoundary>}

            {!error && <Categories products={products} shown={HERO.map((photo) => photo.slug)} />}

            {products && <OffersSection offers={possibleOffers(offers, products)} />}

            <section className="pt-16 sm:pt-24">
                <Container>
                    <div className="mb-8 text-center">
                        <p className={eyebrowClass}>Shop</p>
                        <h2 className={`mt-3 ${sectionTitleClass}`}>The collection</h2>
                    </div>

                    {error ? <ErrorState message={error} /> : products ? (
                        <>
                            <ProductGrid products={featured(products)} eager={false} />
                            <p className="mt-12 text-center">
                                <ButtonLink to="/shop" variant="secondary">
                                    {products.length > FEATURED ? `View all ${products.length} pieces` : "Shop the collection"}
                                </ButtonLink>
                            </p>
                        </>
                    ) : (
                        <>
                            <ProductGridSkeleton />
                            <SlowHint />
                        </>
                    )}
                </Container>
            </section>

            <ReelsSection />

            {/* Deep plum with the logo's gold, centred, with a thin gold line
                between columns (two by two on phones, four in a row on wide screens). */}
            <section className="mt-16 bg-plum-dark text-ivory sm:mt-24">
                <Container className="grid grid-cols-2 gap-y-12 py-14 lg:grid-cols-4 lg:py-20">
                    {PROMISES.map(({ Icon, title, text }, i) => (
                        <div key={title} className={`flex flex-col items-center border-gold/25 px-3 text-center lg:px-6 ${i % 2 === 1 ? "border-l" : ""} ${i === 2 ? "lg:border-l" : ""}`}>
                            <Icon className="text-gold" width={30} height={30} strokeWidth={1.1} />
                            <h2 className="mt-5 text-xl leading-tight sm:text-2xl">{title}</h2>
                            <span className="mt-4 h-px w-8 bg-gold" aria-hidden="true" />
                            <p className="mt-4 max-w-[15rem] text-[13px] leading-relaxed text-ivory/75">{text}</p>
                        </div>
                    ))}
                </Container>
            </section>

            <section className="pt-20 sm:pt-28">
                <Container className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
                    <img src={sized(STORY_PHOTO, 900)} srcSet={srcSet(STORY_PHOTO, [450, 700, 900, 1200])}
                        sizes="(min-width: 1024px) 45vw, 100vw" alt="The Olive Aura co-ord set" loading="lazy"
                        className="aspect-[4/5] w-full rounded-card bg-sand object-cover" />
                    <div className="lg:max-w-md">
                        <p className={eyebrowClass}>Our story</p>
                        <h2 className={`mt-3 ${sectionTitleClass}`}>A small label from {business.city.split(",")[0]}</h2>
                        <p className="mt-5 leading-relaxed text-muted">
                            {business.name} makes clothes you reach for every day that still feel special.
                            We choose every print for its colour, check each piece before it's packed, and
                            reply to every message ourselves.
                        </p>
                        <ButtonLink to="/shop" variant="secondary" className="mt-8">Explore the prints</ButtonLink>
                    </div>
                </Container>
            </section>
        </>
    );
}

export default Home
