import { useState, useEffect, useRef } from "react"
import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import { getGuestCart, updateGuestCartItem, removeFromGuestCart } from "../lib/guestCart"
import { getToken, authFetch, failureMessage, sessionEnded } from "../lib/api"
import { mergeLeftovers } from "../lib/account"
import { announceCartChange } from "../lib/cartCount"
import { bestOffer, notInCart, nudgeText, offerNudge, possibleOffers } from "../lib/offers"
import { loadCatalog, useProducts } from "../lib/useProducts"
import type { Product, Variant } from "../lib/products"
import { MAX_PER_ITEM } from "../lib/guestCart"
import { shipping } from "../lib/business"
import { formatPrice } from "../lib/format"
import { sized } from "../lib/images"
import { capsLinkClass, linkClass, pageTopClass } from "../lib/styles"
import { useInView } from "../lib/useInView"
import { usePageTitle } from "../lib/usePageTitle"
import { Button, ButtonLink, Container, EmptyState, ErrorState, Notice, PageHeader, PageLoading } from "../components/ui"
import { BagIcon } from "../components/icons"
import { AllCoupons, CodeBox } from "../components/Coupons"
import { MergeNotice } from "../components/MergeNotice"
import { Suggestions } from "../components/Suggestions"

type CartLine = {
    id: string;
    variantId: string;
    quantity: number;
    productName: string;
    slug: string | null;
    image: string;
    price: number;
    // Unknown for a guest's item when the shop can't be reached.
    categoryId: string | null;
    size: string;
    color: string;
    // Why this line can't be bought as it is.
    problem: string | null;
    // How many are left, when that's known.
    stock: number | null;
};

// What GET /cart sends back for each item.
type ServerCartItem = {
    id: string;
    variantId: string;
    quantity: number;
    variant: {
        size: string;
        color: string;
        priceOverride: number | null;
        stockQuantity: number;
        product: { categoryId: string; name: string; slug: string; images: string[]; basePrice: number; isActive: boolean };
    };
};

const LOAD_FAILED = "We couldn't load your cart. Check your connection and try again.";

function stockProblem(stock: number, quantity: number) {
    if (stock <= 0) return "Sold out in this size. Please remove it.";
    if (stock < quantity) return `Only ${stock} left in this size.`;
    return null;
}

// A guest's cart is saved in the browser with the price on the day it was
// added. Checkout charges today's, so show today's, and what has sold out.
async function guestLines(): Promise<CartLine[]> {
    const items = getGuestCart();
    if (items.length === 0) return [];

    const live = new Map<string, { product: Product; variant: Variant }>();
    const catalog = await loadCatalog().catch(() => null);
    for (const product of catalog?.products ?? []) {
        for (const variant of product.variants) live.set(variant.id, { product, variant });
    }

    return items.map((item) => {
        const line = { ...item, id: item.variantId, slug: item.slug ?? null, categoryId: null, problem: null, stock: null };
        const found = live.get(item.variantId);
        if (!found) return { ...line, problem: catalog ? "No longer available. Please remove it." : null };
        return {
            ...line,
            productName: found.product.name,
            slug: found.product.slug,
            price: found.variant.priceOverride ?? found.product.basePrice,
            categoryId: found.product.categoryId,
            problem: stockProblem(found.variant.stockQuantity, item.quantity),
            stock: found.variant.stockQuantity,
        };
    });
}

async function fetchLines(): Promise<CartLine[]> {
    if (getToken()) {
        await mergeLeftovers();
        const data = await authFetch("/cart");
        if (!data.cart) throw new Error(data.error ?? "Could not load your cart");

        return data.cart.items.map((item: ServerCartItem) => ({
            id: item.id,
            variantId: item.variantId,
            quantity: item.quantity,
            productName: item.variant.product.name,
            slug: item.variant.product.slug,
            image: item.variant.product.images[0] ?? "",
            price: item.variant.priceOverride ?? item.variant.product.basePrice,
            categoryId: item.variant.product.categoryId,
            size: item.variant.size,
            color: item.variant.color,
            problem: !item.variant.product.isActive
                ? "No longer available. Please remove it."
                : stockProblem(item.variant.stockQuantity, item.quantity),
            stock: item.variant.stockQuantity,
        }));
    }

    return guestLines();
}

function Cart() {
    usePageTitle("Your cart");
    const { products, offers } = useProducts();
    const [lines, setLines] = useState<CartLine[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState("");
    const [busyId, setBusyId] = useState<string | null>(null);
    const checkoutButton = useRef<HTMLDivElement>(null);
    const checkoutInView = useInView(checkoutButton, lines);

    function reload() {
        return fetchLines()
            .then(setLines)
            .catch((err) => setError(failureMessage(err, LOAD_FAILED)));
    }

    useEffect(() => {
        let live = true;
        fetchLines()
            .then((found) => { if (live) setLines(found); })
            .catch((err) => { if (live) setError(failureMessage(err, LOAD_FAILED)); });
        return () => { live = false; };
    }, []);

    async function changeQuantity(line: CartLine, newQuantity: number) {
        if (newQuantity < 1) return;
        setBusyId(line.id);
        setMessage("");

        try {
            if (getToken()) {
                const data = await authFetch(`/cart/items/${line.id}`, {
                    method: "PATCH",
                    body: JSON.stringify({ quantity: newQuantity }),
                });

                if (data.error) {
                    setMessage(data.error);
                    return;
                }
                announceCartChange();
            } else {
                updateGuestCartItem(line.variantId, newQuantity);
            }
            await reload();
        } catch (err) {
            setMessage(failureMessage(err));
        } finally {
            setBusyId(null);
        }
    }

    async function removeLine(line: CartLine) {
        setBusyId(line.id);
        setMessage("");

        try {
            if (getToken()) {
                const data = await authFetch(`/cart/items/${line.id}`, { method: "DELETE" });
                // Already gone (removed in another tab) is as good as removed.
                if (data.error && data.error !== "Cart item not found") {
                    setMessage(data.error);
                    return;
                }
                announceCartChange();
            } else {
                removeFromGuestCart(line.variantId);
            }
            await reload();
        } catch (err) {
            setMessage(failureMessage(err));
        } finally {
            setBusyId(null);
        }
    }

    if (error) return <ErrorState message={error} />;
    if (!lines) return <PageLoading />;

    if (lines.length === 0) {
        return (
            <EmptyState title="Your cart is empty" icon={<BagIcon width={40} height={40} />}
                action={<ButtonLink to="/shop">Shop the collection</ButtonLink>}>
                <MergeNotice className="mb-4 text-left" />
                <p>{!getToken() && sessionEnded() ? "You've been logged out, so your saved cart isn't showing." : "Once you add something, it'll wait for you here."}</p>
                {!getToken() && <p className="mt-2"><Link to="/login?from=/cart" className={linkClass}>Log in to see your saved cart</Link></p>}
            </EmptyState>
        );
    }

    const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
    const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
    const freeShipping = itemCount >= shipping.freeFromItems;
    // An item whose category isn't known counts as the same category as the
    // others like it, so the cart never promises more than checkout gives.
    const offerLines = lines.map((line) => ({ ...line, categoryId: line.categoryId ?? "" }));
    const offer = bestOffer(offerLines, offers);
    const next = offerNudge(offerLines, possibleOffers(offers, products ?? [], offerLines));
    const toFreeShipping = shipping.freeFromItems - itemCount;
    const nudge = next ? `${nudgeText(next, notInCart(products ?? [], offerLines))}.`
        : freeShipping ? null : `Add ${toFreeShipping} more ${toFreeShipping === 1 ? "item" : "items"} for free shipping.`;
    const toPay = subtotal - (offer?.discount ?? 0);
    const blocked = lines.some((line) => line.problem);
    const shippingFrom = formatPrice(Math.min(...Object.values(shipping.rates)));

    return (
        <>
            <Container className={pageTopClass}>
                <PageHeader title="Your cart" />

                <MergeNotice className="mb-6" />

                {message && <Notice tone="error" className="mb-6">{message}</Notice>}

                <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-16">
                    <ul className="self-start divide-y divide-stone border-y border-stone">
                        {lines.map((line) => {
                            const busy = busyId === line.id;
                            const name = line.slug
                                ? <Link to={`/products/${line.slug}`} className="hover:text-plum">{line.productName}</Link>
                                : line.productName;

                            return (
                                <li key={line.id} className={`flex gap-4 py-6 transition-opacity sm:gap-6 ${busy ? "opacity-60" : ""}`}>
                                    {/* The name beside it is the link for keyboards and screen readers. */}
                                    <PhotoLink slug={line.slug}>
                                        {line.image && <img src={sized(line.image, 240)} alt="" className="size-full object-cover" />}
                                    </PhotoLink>

                                    <div className="flex min-w-0 flex-1 flex-col">
                                        <div className="flex justify-between gap-4">
                                            <div>
                                                <h2 className="font-serif text-xl leading-snug">{name}</h2>
                                                <p className="mt-1 text-sm text-muted">Size {line.size} · {line.color}</p>
                                                <p className="mt-1 text-sm text-muted">{formatPrice(line.price)} each</p>
                                                {line.problem && <p className="mt-2 text-sm text-rust">{line.problem}</p>}
                                                {line.problem && line.stock !== null && line.stock > 0 && line.stock < line.quantity && (
                                                    <button type="button" disabled={busy} onClick={() => changeQuantity(line, line.stock!)}
                                                        className="mt-1 min-h-11 text-sm font-medium underline decoration-muted/60 underline-offset-4">
                                                        Change to {line.stock}
                                                    </button>
                                                )}
                                            </div>
                                            <p className="shrink-0 text-sm">{formatPrice(line.price * line.quantity)}</p>
                                        </div>

                                        <div className="mt-auto flex items-center justify-between pt-4">
                                            <div className="flex items-center rounded-box border border-stone">
                                                <button type="button" aria-label="One fewer" disabled={busy || line.quantity <= 1}
                                                    onClick={() => changeQuantity(line, line.quantity - 1)}
                                                    className="size-11 rounded-l-box text-lg transition-colors hover:bg-sand disabled:text-muted/50 disabled:hover:bg-transparent">−</button>
                                                <span className="w-8 text-center text-sm" aria-live="polite">{line.quantity}</span>
                                                <button type="button" aria-label="One more" disabled={busy || line.quantity >= Math.min(MAX_PER_ITEM, line.stock ?? MAX_PER_ITEM)}
                                                    onClick={() => changeQuantity(line, line.quantity + 1)}
                                                    className="size-11 rounded-r-box text-lg transition-colors hover:bg-sand disabled:text-muted/50">+</button>
                                            </div>
                                            <button type="button" disabled={busy} onClick={() => removeLine(line)}
                                                className={`text-muted ${capsLinkClass}`}>
                                                Remove
                                            </button>
                                        </div>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>

                    <aside className="h-fit rounded-card bg-sand p-6 sm:p-8 lg:sticky lg:top-28">
                        <h2 className="text-2xl">Order summary</h2>
                        <dl className="mt-6 space-y-3 text-sm">
                            <div className="flex justify-between">
                                <dt>Subtotal ({itemCount} {itemCount === 1 ? "item" : "items"})</dt>
                                <dd>{formatPrice(subtotal)}</dd>
                            </div>
                            {offer && (
                                <div className="flex justify-between gap-4 text-plum">
                                    <dt>Coupon applied: {offer.code}</dt>
                                    <dd className="shrink-0">−{formatPrice(offer.discount)}</dd>
                                </div>
                            )}
                            {freeShipping ? (
                                <div className="flex justify-between">
                                    <dt>Shipping</dt>
                                    <dd>Free</dd>
                                </div>
                            ) : (
                                <div className="flex justify-between">
                                    <dt>Shipping</dt>
                                    <dd>From {shippingFrom}</dd>
                                </div>
                            )}
                            {(freeShipping || offer) && (
                                <div className="flex justify-between border-t border-stone pt-3 text-base font-medium">
                                    <dt>{freeShipping ? "Total" : "Total before shipping"}</dt>
                                    <dd>{formatPrice(toPay)}</dd>
                                </div>
                            )}
                        </dl>
                        {nudge && (
                            <p className="mt-4 rounded-box bg-plum-soft px-3 py-2.5 text-sm text-plum">
                                {nudge}
                                {/* Until shipping is free, there are pieces to add just below. */}
                                {freeShipping && <> <Link to="/shop" className={`whitespace-nowrap ${linkClass}`}>Add more</Link></>}
                            </p>
                        )}
                        <div className="mt-1 flex flex-wrap justify-between gap-x-4">
                            <AllCoupons products={products} offers={offers} className={`min-h-11 text-sm ${linkClass}`} />
                            <CodeBox lines={offerLines} products={products} offers={offers} />
                        </div>
                        <p className="mt-3 border-t border-stone pt-4 text-xs leading-relaxed text-muted">
                            {freeShipping
                                ? `Free shipping on orders of ${shipping.freeFromItems} or more items.`
                                : `For ${shipping.paidItems}, the whole order ships for ${formatPrice(shipping.rates.tamilNadu)} in Tamil Nadu and ${formatPrice(shipping.rates.restOfIndia)} for most of India.`}
                        </p>
                        {blocked ? (
                            <>
                                <Button className="mt-6 w-full" disabled>Checkout</Button>
                                <p className="mt-3 text-center text-xs text-rust">Fix the items marked in red to continue.</p>
                            </>
                        ) : (
                            <div ref={checkoutButton} className="mt-6"><ButtonLink to="/checkout" className="w-full">Checkout</ButtonLink></div>
                        )}
                        {!getToken() && (
                            <p className="mt-3 text-center text-xs text-muted">Next, you'll log in with a code we email you.</p>
                        )}
                        <p className="mt-2 text-center">
                            <Link to="/shop" className={capsLinkClass}>Continue shopping</Link>
                        </p>
                    </aside>
                </div>

                {/* Only until shipping is free: after that nothing competes with Checkout. */}
                {!freeShipping && !blocked && products && (
                    <Suggestions title={next ? `Add ${next.items} more, save ${formatPrice(next.offer.discount)}` : `Add ${toFreeShipping} more, ship free`} products={products}
                        beside={products.filter((p) => lines.some((line) => line.slug === p.slug))} />
                )}
            </Container>

            {/* Phones: as on the product and payment pages, the next step stays in reach. */}
            {!checkoutInView && !blocked && (
                <div data-buy-bar className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-4 border-t border-stone bg-ivory px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
                    <p className="shrink-0 leading-tight">
                        {formatPrice(toPay)}
                        <span className="block text-xs text-muted">{freeShipping ? "Free shipping" : `Plus shipping from ${shippingFrom}`}</span>
                    </p>
                    <ButtonLink to="/checkout" className="flex-1">Checkout</ButtonLink>
                </div>
            )}
        </>
    );
}

function PhotoLink({ slug, children }: { slug: string | null; children: ReactNode }) {
    const box = "block aspect-[2/3] overflow-hidden rounded-box w-24 shrink-0 self-start bg-sand sm:w-28";
    return slug
        ? <Link to={`/products/${slug}`} tabIndex={-1} aria-hidden="true" className={box}>{children}</Link>
        : <div className={box}>{children}</div>;
}

export default Cart
