import { useState, useEffect, useLayoutEffect, useRef } from "react"
import type { ReactNode } from "react"
import { Link, useParams } from "react-router-dom"
import { addToGuestCart, getGuestCart, MAX_PER_ITEM } from "../lib/guestCart"
import { getToken, authFetch, DOWN_MESSAGE, failureMessage, ServerDownError } from "../lib/api"
import { announceCartChange, useCounted } from "../lib/cartCount"
import { bySize, isSoldOut } from "../lib/products"
import type { Product } from "../lib/products"
import { useInView } from "../lib/useInView"
import { loadProduct, useProducts } from "../lib/useProducts"
import { offerLine, possibleOffers } from "../lib/offers"
import { AllCoupons } from "../components/Coupons"
import { DeliveryCheck } from "../components/DeliveryCheck"
import { Suggestions } from "../components/Suggestions"
import { formatPrice, percentOff } from "../lib/format"
import { sized, srcSet } from "../lib/images"
import { usePageTitle } from "../lib/usePageTitle"
import { trackAddToCart, trackViewItem } from "../lib/analytics"
import { business, returns, shipping } from "../lib/business"
import { badgeClass, capsLinkClass, eyebrowClass, linkClass, pageTitleClass } from "../lib/styles"
import { Button, ButtonLink, Container, EmptyState, ErrorState, Notice, Skeleton, SlowHint } from "../components/ui"
import { ChevronLeft, ChevronRight, CloseIcon, LockIcon, ReturnIcon, ShareIcon, ZoomIcon } from "../components/icons"
import { CareList, DetailsTable, SizeChartTable } from "../components/ProductInfo"

// "Only 2 left" shows at this stock level or below.
const LOW_STOCK = 3;

// Under the Add to cart button, for "Added to your cart", View cart and the
// floating coupon card: with less than this free, the bar has the button.
const ROOM_FOR_COUPONS = 220;

function ProductDetail() {
    const { slug } = useParams();

    // undefined while loading, null when there's no such product.
    const [loaded, setLoaded] = useState<Product | null | undefined>();
    const [error, setError] = useState<string | null>(null);
    const [loadedSlug, setLoadedSlug] = useState(slug);
    const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
    const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
    const [adding, setAdding] = useState(false);
    const { products, offers } = useProducts();
    // Until it has loaded, what the list says about it.
    const product = loaded === undefined ? products?.find((p) => p.slug === slug) : loaded;
    const coupons = possibleOffers(offers, products ?? []);
    const said = useRef<HTMLDivElement>(null);
    const addButton = useRef<HTMLDivElement>(null);
    const buttonInView = useInView(addButton, product, coupons.length > 0 ? ROOM_FOR_COUPONS : 0);
    const inCart = useCounted();

    // Moving to another product starts over: nothing selected, no old message.
    if (loadedSlug !== slug) {
        setLoadedSlug(slug);
        setLoaded(undefined);
        setError(null);
        setSelectedVariantId(null);
        setMessage(null);
    }

    usePageTitle(product === null ? "Not found" : product?.name, { description: product?.description, missing: product === null });

    useEffect(() => {
        if (!slug) return;
        let live = true;
        loadProduct(slug)
            .then((found) => {
                if (!live) return;
                setLoaded(found);
                if (found) trackViewItem({ id: found.id, name: found.name, price: found.basePrice, quantity: 1 });
            })
            .catch((err) => {
                if (live) setError(err instanceof ServerDownError ? DOWN_MESSAGE : "We couldn't load this piece. Check your connection and try again.");
            });
        return () => { live = false; };
    }, [slug]);

    // "Please choose a size", or why it can't be added, comes up by the sizes:
    // go there if the button that was tapped is the one in the bar.
    useEffect(() => {
        if (message?.tone === "error") said.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, [message]);

    if (error && !product) return <ErrorState message={error} />;
    if (product === undefined) return <ProductSkeleton />;
    if (product === null) {
        return (
            <EmptyState title="We couldn't find that piece"
                action={<ButtonLink to="/shop">Shop all</ButtonLink>}>
                <p>It may have sold out for good, or the link may be incomplete.</p>
            </EmptyState>
        );
    }

    const variants = bySize(product.variants);
    // Only a piece made in one size is chosen for them. The last size left of
    // several isn't: it may not be theirs, and sizes can't be returned.
    const only = variants.length === 1 && variants[0]!.stockQuantity > 0 ? variants[0]! : null;
    const selected = variants.find((v) => v.id === selectedVariantId) ?? only;
    const price = selected?.priceOverride ?? product.basePrice;
    const off = percentOff(price, product.compareAtPrice);
    const soldOut = isSoldOut(product);
    const colours = [...new Set(variants.map((v) => v.color))];

    async function handleAddToCart() {
        if (!product) return;
        if (!selected) {
            setMessage({ tone: "error", text: "Please choose a size." });
            return;
        }

        setAdding(true);
        setMessage(null);

        try {
            if (getToken()) {
                const data = await authFetch("/cart/items", {
                    method: "POST",
                    body: JSON.stringify({ variantId: selected.id, quantity: 1 }),
                });

                if (data.error) {
                    setMessage({ tone: "error", text: data.error });
                    return;
                }
                announceCartChange();
            } else {
                const already = getGuestCart().find((item) => item.variantId === selected.id)?.quantity ?? 0;
                if (already >= Math.min(selected.stockQuantity, MAX_PER_ITEM)) {
                    setMessage({
                        tone: "error", text: already >= MAX_PER_ITEM
                            ? `You can order up to ${MAX_PER_ITEM} of each item.`
                            : `We only have ${selected.stockQuantity} in this size, and ${selected.stockQuantity === 1 ? "it's" : "they're"} already in your cart.`
                    });
                    return;
                }
                addToGuestCart({
                    variantId: selected.id,
                    quantity: 1,
                    productName: product.name,
                    slug: product.slug,
                    image: product.images[0] ?? "",
                    price: selected.priceOverride ?? product.basePrice,
                    size: selected.size,
                    color: selected.color,
                });
            }

            setMessage({ tone: "success", text: `Added size ${selected.size} to your cart.` });
            trackAddToCart({ id: product.id, name: product.name, price: selected.priceOverride ?? product.basePrice, quantity: 1, size: selected.size });
        } catch (err) {
            setMessage({ tone: "error", text: failureMessage(err) });
        } finally {
            setAdding(false);
        }
    }

    const saving = offerLine(coupons);
    const toFreeShipping = shipping.freeFromItems - (inCart ?? shipping.freeFromItems);

    return (
        <>
            <ProductStructuredData product={product} />
            <Container className="pt-2 sm:pt-6">
                <nav className="mb-1 flex items-center text-xs tracking-[0.14em] text-muted uppercase sm:mb-3" aria-label="Breadcrumb">
                    <Link to="/shop" className={`shrink-0 ${capsLinkClass}`}>Shop</Link>
                    <span className="mx-2">/</span>
                    <span className="truncate text-ink">{product.name}</span>
                </nav>

                <div className="grid gap-3 sm:gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
                    <Gallery key={product.id} images={product.images} name={product.name} />

                    <div className="lg:sticky lg:top-28 lg:self-start">
                        <div className="flex min-h-11 items-center justify-between gap-3">
                            <p className={eyebrowClass}>{product.category?.name}</p>
                            <ShareButton key={product.id} name={product.name} slug={product.slug} />
                        </div>
                        <h1 className={pageTitleClass}>{product.name}</h1>

                        <p className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xl">
                            {formatPrice(price)}
                            {off > 0 && (
                                <>
                                    <span className="text-base text-muted line-through">{formatPrice(product.compareAtPrice!)}</span>
                                    <span className={`self-center bg-plum-soft text-plum ${badgeClass}`}>{off}% off</span>
                                </>
                            )}
                        </p>
                        <p className="mt-2 text-sm text-muted">
                            Free shipping on {shipping.freeFromItems} or more items.
                        </p>
                        {coupons.length > 0 && !soldOut && (
                            <div className="mt-1 text-sm text-plum">{saving && `${saving} `}<AllCoupons products={products} offers={offers} className={`relative whitespace-nowrap after:absolute after:-inset-x-1 after:-inset-y-3 ${linkClass}`} /></div>
                        )}

                        {colours.length > 0 && (
                            <p className="mt-8 text-sm"><span className="text-muted">Colour:</span> {colours.join(", ")}</p>
                        )}

                        <fieldset className="mt-5">
                            {/* Floated, the legend shares its line with the size chart link
                                (a fieldset otherwise draws its legend apart from the rest). */}
                            <legend className="float-left mb-3 text-sm">
                                <span className="text-muted">Size:</span> {selected?.size ?? "choose one"}
                            </legend>
                            {product.sizeChart.trim() && (
                                <SizeChartButton text={product.sizeChart} name={product.name} className="float-right" />
                            )}
                            <div className="clear-both grid grid-cols-5 gap-2">
                                {variants.map((variant) => {
                                    const out = variant.stockQuantity <= 0;
                                    const isSelected = variant.id === selected?.id;
                                    return (
                                        <button key={variant.id} type="button" disabled={out} aria-pressed={isSelected}
                                            onClick={() => { setSelectedVariantId(variant.id); setMessage(null); }}
                                            aria-label={out ? `${variant.size}, sold out` : variant.size}
                                            className={`h-12 rounded-box border text-sm transition-colors ${isSelected
                                                ? "border-ink bg-ink text-ivory"
                                                : out
                                                    ? "cursor-not-allowed border-stone text-muted/60 line-through"
                                                    : "border-stone bg-white hover:border-ink"}`}>
                                            {variant.size}
                                        </button>
                                    );
                                })}
                            </div>
                        </fieldset>

                        {selected && selected.stockQuantity <= LOW_STOCK && (
                            <p className="mt-3 text-sm text-plum">Only {selected.stockQuantity} left in this size.</p>
                        )}

                        {!soldOut && (
                            <p className="mt-3 text-sm text-muted">
                                Between sizes? <a href={business.phoneHref} className={linkClass}>Call</a> or{" "}
                                <a href={`mailto:${business.email}`} className={linkClass}>email us</a> first, as we can't take back a size that doesn't fit.
                            </p>
                        )}

                        <div ref={addButton}>
                            <Button className="mt-6 w-full" onClick={handleAddToCart} disabled={adding || soldOut}>
                                {soldOut ? "Sold out" : adding ? "Adding…" : "Add to cart"}
                            </Button>
                        </div>

                        {/* Scrolled to with the sizes above it in sight, and clear of the bar and the card. */}
                        <div ref={said} className="scroll-mt-88 scroll-mb-52 lg:scroll-mb-6">
                            {message && (
                                <Notice tone={message.tone} className="mt-4">
                                    {message.text}
                                    {/* With coupons on, the floating card says what to add. */}
                                    {message.tone === "success" && toFreeShipping > 0 && coupons.length === 0 && (
                                        <> <Link to="/shop" className={linkClass}>Add {toFreeShipping} more</Link> and shipping is free.</>
                                    )}
                                </Notice>
                            )}
                        </div>
                        {message?.tone === "success" && <ButtonLink to="/cart" variant="secondary" className="mt-3 w-full">View cart</ButtonLink>}

                        <ul className="mt-6 space-y-2 text-sm text-muted">
                            <li className="flex items-start gap-2.5"><LockIcon width={18} height={18} className="mt-px shrink-0" /> UPI, cards and netbanking through Razorpay</li>
                            <li className="flex items-start gap-2.5"><ReturnIcon width={18} height={18} className="mt-px shrink-0" /> Damaged or wrong item? We'll replace it, or refund you</li>
                        </ul>

                        {!soldOut && <DeliveryCheck />}

                        <div className="mt-10 divide-y divide-stone border-y border-stone">
                            <Details title="Description" open>
                                <p className="whitespace-pre-line">{product.description}</p>
                            </Details>
                            {product.sizeChart.trim() && (
                                <Details title="Size chart">
                                    <p className="mb-2">Measurements in inches.</p>
                                    <SizeChartTable text={product.sizeChart} />
                                    <p className="mt-3">{SIZE_HELP}</p>
                                </Details>
                            )}
                            <Details title="Product details">
                                <DetailsTable text={product.details} extra={[
                                    { label: "Country of origin", value: business.countryOfOrigin },
                                    { label: "Sold by", value: `${business.legalName}, ${business.city}` },
                                ]} />
                            </Details>
                            {product.care.trim() && (
                                <Details title="Wash care">
                                    <CareList text={product.care} />
                                </Details>
                            )}
                            <Details title="Delivery">
                                <p>
                                    We dispatch within {shipping.dispatchDays}, and it usually reaches you
                                    within {shipping.deliveryDays} after that. Orders of {shipping.freeFromItems} or
                                    more items ship free. For {shipping.paidItems}, the whole order ships for
                                    {" "}{formatPrice(shipping.rates.tamilNadu)} in Tamil Nadu
                                    and {formatPrice(shipping.rates.restOfIndia)} for most of India.
                                    {" "}<Link to="/shipping" className={linkClass}>Shipping policy</Link>
                                </p>
                            </Details>
                            <Details title="Cancellations and returns">
                                <p>
                                    Cancel within {returns.cancelWindow} of paying for a full refund. We don't
                                    take returns or exchanges for a change of mind or the wrong size ordered
                                    {product.sizeChart.trim() ? ", so please check the size chart first" : ""}.
                                    If it arrives damaged or defective, or we send the wrong item or size,
                                    tell us within {returns.returnWindowDays} days of delivery and we'll
                                    replace it, or refund you.
                                    {" "}<Link to="/refunds" className={linkClass}>Returns policy</Link>
                                </p>
                            </Details>
                        </div>
                    </div>
                </div>
                <Suggestions title="You may also like" beside={[product]} products={products ?? []} />
            </Container>

            {/* Phones: the price and the button stay in reach while the real ones
                are off the screen (index.css makes room for it under the footer). */}
            {!buttonInView && !soldOut && (
                <div data-buy-bar className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-4 border-t border-stone bg-ivory px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
                    <p className="shrink-0 leading-tight">
                        {formatPrice(price)}
                        <span className="block text-xs text-muted">{selected ? `Size ${selected.size}` : "Choose a size"}</span>
                    </p>
                    {message?.tone === "success"
                        ? <ButtonLink to="/cart" className="flex-1">View cart</ButtonLink>
                        : <Button className="flex-1" onClick={handleAddToCart} disabled={adding}>{adding ? "Adding…" : "Add to cart"}</Button>}
                </div>
            )}
        </>
    );
}

// Opens the phone's own share sheet (WhatsApp first, for most customers).
// Computers without one get the link copied instead.
function ShareButton({ name, slug }: { name: string; slug: string }) {
    const [note, setNote] = useState("");

    async function share() {
        // Without the ad or search tags this visitor may have come in with.
        const url = `${window.location.origin}/products/${slug}`;
        try {
            if (navigator.share) await navigator.share({ title: name, url });
            else {
                await navigator.clipboard.writeText(url);
                setNote("Link copied");
            }
        } catch (err) {
            // They closed the share sheet: nothing to say.
            if ((err as Error).name !== "AbortError") setNote("Couldn't share it");
        }
    }

    return (
        <div className="flex shrink-0 items-center gap-1">
            <p role="status" className="text-xs text-muted">{note}</p>
            <button type="button" onClick={share} aria-label={`Share ${name}`}
                className="-mr-2 flex size-11 items-center justify-center transition-colors hover:text-plum">
                <ShareIcon />
            </button>
        </div>
    );
}

// Lets Google show the price and "In stock" in its results.
function ProductStructuredData({ product }: { product: Product }) {
    const data = {
        "@context": "https://schema.org",
        "@type": "Product",
        name: product.name,
        description: product.description,
        image: product.images.map((src) => sized(src, 1200)),
        brand: { "@type": "Brand", name: business.name },
        ...(product.category && { category: product.category.name }),
        offers: {
            "@type": "Offer",
            url: `https://www.mellorabelle.com/products/${product.slug}`,
            priceCurrency: "INR",
            price: product.basePrice,
            itemCondition: "https://schema.org/NewCondition",
            availability: `https://schema.org/${isSoldOut(product) ? "OutOfStock" : "InStock"}`,
            seller: { "@type": "Organization", name: business.name },
        },
    };
    // Escaped, so no product text can close the script tag.
    return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

const SIZE_HELP = (
    <>
        We can't take returns for a size that doesn't fit. If you're between sizes,
        email <a href={`mailto:${business.email}`} className={linkClass}>{business.email}</a> or
        call <a href={business.phoneHref} className={`whitespace-nowrap ${linkClass}`}>{business.phone}</a> before
        you order and we'll help you choose.
    </>
);

// Opens over the page, next to the size buttons, so choosing a size doesn't
// mean losing your place.
function SizeChartButton({ text, name, className = "" }: { text: string; name: string; className?: string }) {
    const dialog = useRef<HTMLDialogElement>(null);

    return (
        <>
            <button type="button" onClick={() => dialog.current?.showModal()} className={`-mt-3 min-h-11 text-sm ${linkClass} ${className}`}>
                Size chart
            </button>
            {/* A click on the dark backdrop lands on the dialog itself and closes it. */}
            <dialog ref={dialog} aria-labelledby="size-chart-title"
                onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }}
                className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-card bg-ivory p-0 text-ink backdrop:bg-ink/40">
                <div className="p-6">
                    <div className="flex items-start justify-between gap-4">
                        <h2 id="size-chart-title" className="text-2xl">Size chart</h2>
                        <button type="button" onClick={() => dialog.current?.close()} aria-label="Close size chart"
                            className="-mt-2 -mr-3 flex size-11 items-center justify-center transition-colors hover:text-plum"><CloseIcon /></button>
                    </div>
                    <p className="mt-1 text-sm text-muted">{name}. Measurements in inches.</p>
                    <div className="mt-4"><SizeChartTable text={text} /></div>
                    <p className="mt-4 text-sm leading-relaxed text-muted">{SIZE_HELP}</p>
                </div>
            </dialog>
        </>
    );
}

function Details({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
    return (
        <details open={open} className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between py-4 text-sm tracking-[0.14em] uppercase transition-colors hover:text-plum [&::-webkit-details-marker]:hidden">
                {title}
                <span aria-hidden="true" className="text-lg leading-none transition-transform group-open:rotate-45">+</span>
            </summary>
            <div className="pb-5 text-sm leading-relaxed text-muted">{children}</div>
        </details>
    );
}

// Phones swipe between photos; computers click a thumbnail or the arrows.
function Gallery({ images, name }: { images: string[]; name: string }) {
    const [index, setIndex] = useState(0);
    const track = useRef<HTMLDivElement>(null);
    const zoom = useRef<HTMLDialogElement>(null);
    // Its large photo is only downloaded once someone asks for it.
    const [zooming, setZooming] = useState(false);

    function openZoom() {
        setZooming(true);
        zoom.current?.showModal();
    }

    function show(i: number) {
        const el = track.current;
        if (!el) return;
        const target = Math.max(0, Math.min(images.length - 1, i));
        el.scrollTo({ left: target * el.clientWidth, behavior: "smooth" });
    }

    function handleScroll() {
        const el = track.current;
        if (el) setIndex(Math.round(el.scrollLeft / el.clientWidth));
    }

    if (images.length === 0) return <div className="aspect-[2/3] rounded-card bg-sand" />;

    return (
        <div className="-mx-4 sm:mx-0 lg:grid lg:grid-cols-[72px_minmax(0,1fr)] lg:gap-4">
            {images.length > 1 && (
                <div className="hidden flex-col gap-3 lg:flex">
                    {images.map((src, i) => (
                        <button key={src} type="button" onClick={() => show(i)} aria-label={`Photo ${i + 1}`}
                            aria-current={i === index}
                            className={`overflow-hidden rounded-box border transition-opacity ${i === index ? "border-ink" : "border-transparent opacity-60 hover:opacity-100"}`}>
                            <img src={sized(src, 150)} alt="" className="aspect-[2/3] w-full object-cover" />
                        </button>
                    ))}
                </div>
            )}

            <div className="relative">
                <div ref={track} onScroll={handleScroll} tabIndex={0} role="group" aria-label={`Photos of ${name}`}
                    className="flex snap-x snap-mandatory overflow-x-auto bg-sand sm:rounded-card [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {images.map((src, i) => (
                        <img key={src} src={sized(src, 900)} srcSet={srcSet(src, [500, 700, 900, 1200, 1600])}
                            sizes="(min-width: 1024px) 50vw, 100vw" alt={`${name}, photo ${i + 1} of ${images.length}`}
                            onClick={openZoom}
                            loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"}
                            className="aspect-[4/5] w-full shrink-0 cursor-zoom-in snap-center object-cover object-[50%_20%] sm:aspect-[3/4]" />
                    ))}
                </div>

                <button type="button" onClick={openZoom} aria-label="See this photo larger"
                    className="absolute top-3 right-3 flex size-11 items-center justify-center rounded-full bg-ivory/85 transition-colors hover:bg-ivory">
                    <ZoomIcon />
                </button>
                <dialog ref={zoom} aria-label={`${name}, large photo`} onClose={() => setZooming(false)}
                    className="m-0 h-dvh max-h-none w-screen max-w-none bg-ivory p-0">
                    {zooming && <ZoomedPhoto src={images[index]!} alt={`${name}, photo ${index + 1} of ${images.length}`} />}
                    <button type="button" onClick={() => zoom.current?.close()} aria-label="Close the large photo"
                        className="fixed top-3 right-3 flex size-11 items-center justify-center rounded-full bg-ivory/90 hover:bg-ivory">
                        <CloseIcon />
                    </button>
                </dialog>

                {images.length > 1 && (
                    <>
                        <button type="button" onClick={() => show(index - 1)} disabled={index === 0} aria-label="Previous photo"
                            className="absolute top-1/2 left-3 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-ivory/85 transition-opacity hover:bg-ivory disabled:opacity-0 sm:flex">
                            <ChevronLeft />
                        </button>
                        <button type="button" onClick={() => show(index + 1)} disabled={index === images.length - 1} aria-label="Next photo"
                            className="absolute top-1/2 right-3 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-ivory/85 transition-opacity hover:bg-ivory disabled:opacity-0 sm:flex">
                            <ChevronRight />
                        </button>
                        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-1.5 lg:hidden" aria-hidden="true">
                            {images.map((src, i) => (
                                <span key={src} className={`h-1.5 rounded-full transition-all ${i === index ? "w-5 bg-ink" : "w-1.5 bg-ink/30"}`} />
                            ))}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}

// The whole photo; a tap shows the print up close, around where they tapped,
// to be moved about with a finger or the scroll bars. Another tap goes back.
function ZoomedPhoto({ src, alt }: { src: string; alt: string }) {
    const [close, setClose] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    const at = useRef({ x: 0.5, y: 0.4 });

    useLayoutEffect(() => {
        const el = box.current;
        if (!el || !close) return;
        el.scrollTo(at.current.x * el.scrollWidth - el.clientWidth / 2, at.current.y * el.scrollHeight - el.clientHeight / 2);
    }, [close]);

    return (
        <div ref={box} className={`size-full overflow-auto overscroll-contain ${close ? "" : "flex items-center justify-center"}`}>
            <button type="button" aria-label={close ? "Show the whole photo" : "Look closer"}
                className={close ? "block aspect-[2/3] w-[max(250vw,140vh)] cursor-zoom-out sm:w-[max(110vw,140vh)]" : "h-full max-w-full cursor-zoom-in"}
                onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    // From the keyboard there's no point tapped: the middle will do.
                    if (e.detail > 0) at.current = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
                    setClose(!close);
                }}>
                <img src={sized(src, 1600)} alt={alt} className={close ? "size-full object-cover" : "h-full w-full object-contain"} />
            </button>
        </div>
    );
}

function ProductSkeleton() {
    return (
        <Container className="pt-2 sm:pt-6">
            <Skeleton className="mt-3.5 mb-[1.125rem] h-4 w-40 sm:mb-[1.625rem]" />
            <div className="grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
                <Skeleton className="-mx-4 aspect-[4/5] sm:mx-0 sm:aspect-[3/4] lg:ml-[88px]" />
                <div>
                    <Skeleton className="h-3 w-28" />
                    <Skeleton className="mt-4 h-10 w-4/5" />
                    <Skeleton className="mt-5 h-6 w-32" />
                    <Skeleton className="mt-10 h-12 w-full" />
                    <Skeleton className="mt-6 h-12 w-full" />
                </div>
            </div>
            <SlowHint />
        </Container>
    );
}

export default ProductDetail
