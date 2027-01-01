import { useEffect, useState } from "react"
import type { FormEvent } from "react"
import { Link, useLocation } from "react-router-dom"
import { useInCart } from "../lib/cartCount"
import { bestOffer, cleanCode, codeAnswer, notInCart, nudgeText, offerNudge, offerStates, openCategories, possibleOffers, shipsFree, whatToAdd } from "../lib/offers"
import type { Offer, OfferLine } from "../lib/offers"
import type { Product } from "../lib/products"
import { formatPrice } from "../lib/format"
import { closedCoupons } from "../lib/resume"
import { buttonClass, inputClass, linkClass } from "../lib/styles"
import { useProducts } from "../lib/useProducts"
import { CopyCode } from "./CopyCode"
import { CheckIcon, CloseIcon, CouponIcon } from "./icons"
import { Button, Modal } from "./ui"

// The cart's items with what the shop's list says about them. Ones no longer
// sold are left out: they can't be ordered.
function useOfferLines(products: Product[]): OfferLine[] {
    const inCart = useInCart();
    return inCart.flatMap(({ variantId, quantity }) => {
        const product = products.find((p) => p.variants.some((v) => v.id === variantId));
        if (!product) return [];
        const variant = product.variants.find((v) => v.id === variantId)!;
        return { quantity, price: variant.priceOverride ?? product.basePrice, categoryId: product.categoryId };
    });
}

// Opens the list of every coupon. Not there while none are switched on.
export function AllCoupons({ products, offers, className }: { products: Product[] | null; offers: Offer[]; className: string }) {
    const [open, setOpen] = useState(false);
    if (!products || possibleOffers(offers, products).length === 0) return null;

    return (
        <>
            <button type="button" onClick={() => setOpen(true)} className={className}>View all coupons</button>
            {open && <CouponList products={products} offers={offers} onClose={() => setOpen(false)} />}
        </>
    );
}

const ANSWER_TONES = { good: "text-olive", almost: "text-plum", wrong: "text-rust" };

// For a code seen in an ad. The answer keeps up with the cart: "Add 1 more
// item" turns into "applied" once it's added.
export function CodeBox({ lines, products, offers }: { lines: OfferLine[]; products: Product[] | null; offers: Offer[] }) {
    const [open, setOpen] = useState(false);
    const [typed, setTyped] = useState("");
    const [code, setCode] = useState("");
    if (!products || offers.length === 0) return null;

    if (!open) return <button type="button" onClick={() => setOpen(true)} className={`min-h-11 text-sm ${linkClass}`}>Have a code?</button>;

    function submit(e: FormEvent) {
        e.preventDefault();
        setTyped(cleanCode(typed));
        setCode(cleanCode(typed));
    }

    const answer = code ? codeAnswer(code, lines, offers, products) : null;
    return (
        <form onSubmit={submit} className="w-full pt-2 pb-1">
            <div className="flex">
                <input autoFocus aria-label="Coupon code" placeholder="Coupon code" value={typed} maxLength={30} enterKeyHint="done"
                    autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
                    onChange={(e) => { setTyped(e.target.value); setCode(""); }} className={`min-w-0 flex-1 rounded-r-none ${inputClass}`} />
                <Button type="submit" className="shrink-0 rounded-l-none" disabled={!cleanCode(typed)}>Apply</Button>
            </div>
            <p role="status" className={`text-sm ${answer ? `mt-2 ${ANSWER_TONES[answer.tone]}` : ""}`}>{answer?.text}</p>
        </form>
    );
}

const STATE_STYLES = {
    applied: { card: "border-plum", amount: "border-plum bg-plum text-ivory", text: "font-medium text-olive" },
    beaten: { card: "border-stone", amount: "border-stone bg-sand text-muted", text: "text-muted" },
    locked: { card: "border-stone", amount: "border-stone bg-plum-soft text-plum", text: "text-plum" },
};

function CouponList({ products, offers, onClose }: { products: Product[]; offers: Offer[]; onClose: () => void }) {
    const { pathname } = useLocation();
    const lines = useOfferLines(products);
    const coupons = offerStates(lines, possibleOffers(offers, products, lines));
    const newOnes = notInCart(products, lines);

    return (
        <Modal label="Coupons" onClose={onClose}>
            {/* From the bottom on phones, in the middle on wide screens. */}
            <div data-coupons className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-card bg-ivory sm:rounded-card sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[30rem] sm:-translate-1/2">
                <div className="flex items-center justify-between border-b border-stone py-2 pr-2 pl-5 sm:pl-6">
                    <h2 className="text-2xl">Coupons</h2>
                    <button type="button" onClick={onClose} aria-label="Close" className="flex size-11 items-center justify-center transition-colors hover:text-plum"><CloseIcon /></button>
                </div>

                <div className="overflow-y-auto px-5 py-5 sm:px-6">
                    <p className="text-sm leading-relaxed text-muted">The biggest one you qualify for applies by itself.</p>
                    <ul className="mt-4 space-y-3">
                        {coupons.map(({ offer, missing, state }) => (
                            <li key={offer.id} data-coupon={offer.id} className={`flex overflow-hidden rounded-box border bg-white ${STATE_STYLES[state].card}`}>
                                <p className={`flex w-24 shrink-0 flex-col items-center justify-center border-r border-dashed font-serif text-2xl leading-none lining-nums ${STATE_STYLES[state].amount}`}>
                                    {formatPrice(offer.discount)}
                                    <span className="mt-1.5 font-sans text-[11px] tracking-[0.14em] uppercase">off</span>
                                </p>
                                <div className="min-w-0 flex-1 px-4 py-3.5 text-sm">
                                    <h3 className="font-sans text-base">{offer.name}</h3>
                                    <p><CopyCode code={offer.code} className="my-1.5" /></p>
                                    {shipsFree(offer) && <p className="text-muted">Free shipping too</p>}
                                    {offer.minCategories > 1 && (
                                        <ul className="mt-2 flex flex-wrap gap-1.5">
                                            {openCategories(products, lines).map(({ id, name }) => {
                                                const have = lines.some((line) => line.categoryId === id);
                                                return (
                                                    <li key={id} className={`inline-flex items-center gap-1 rounded-tag px-2 py-1 text-xs ${have ? "bg-olive-soft text-olive" : "bg-sand text-muted"}`}>
                                                        {have && <CheckIcon width={12} height={12} strokeWidth={2.2} />}{name}{have && <span className="sr-only"> (in your cart)</span>}
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}
                                    <p className={`mt-2 flex items-center gap-1.5 ${STATE_STYLES[state].text}`}>
                                        {state === "applied" && <CheckIcon width={16} height={16} strokeWidth={2} className="shrink-0" />}
                                        {state === "applied" ? "Applied to your cart" : state === "beaten" ? "You already have a bigger one" : whatToAdd(missing, newOnes)}
                                    </p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="border-t border-stone px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-4">
                    {pathname === "/shop"
                        ? <button type="button" onClick={onClose} className={buttonClass("primary", "w-full")}>Keep shopping</button>
                        : <Link to="/shop" onClick={onClose} className={buttonClass("primary", "w-full")}>Shop the collection</Link>}
                </div>
            </div>
        </Modal>
    );
}

// The floating card: what one more item would save, and what the cart saves
// now. Only on the pages where people pick clothes; index.css places it.
export function CouponCard() {
    const { pathname } = useLocation();
    const picking = pathname === "/" || pathname === "/shop" || pathname.startsWith("/products/");
    return picking ? <Card pathname={pathname} /> : null;
}

function Card({ pathname }: { pathname: string }) {
    const { products: found, offers } = useProducts(pathname);
    const products = found ?? [];
    const lines = useOfferLines(products);
    const [closed, setClosed] = useState(() => closedCoupons.read()?.keys ?? "");
    const [open, setOpen] = useState(false);
    const [shrunk, setShrunk] = useState("");

    const now = bestOffer(lines, offers);
    const next = offerNudge(lines, possibleOffers(offers, products, lines));
    // Closed stays closed until the cart gets to another coupon.
    const key = `[${now?.id ?? ""}>${next?.offer.id ?? ""}]`;
    const applied = now && (next ? `${now.code} applied` : `${now.code} applied, ${formatPrice(now.discount)} off`);
    const text = lines.length === 0 ? null : next ? nudgeText(next, notInCart(products, lines)) : applied;

    // Once they scroll on, it's one slim line with the same offer. A change in the
    // cart brings back the whole card.
    useEffect(() => {
        const from = window.scrollY;
        const onScroll = () => { if (Math.abs(window.scrollY - from) > 150) setShrunk(key); };
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, [key]);
    const small = shrunk === key;

    function close() {
        closedCoupons.save({ keys: closed + key });
        setClosed(closed + key);
    }

    return (
        <>
            {text && !closed.includes(key) && (
                <aside data-coupon-card data-small={small || undefined} aria-label="Coupons" className="coupon-card fixed z-20 flex items-center rounded-card bg-plum text-ivory">
                    {small ? (
                        <button type="button" onClick={() => setOpen(true)} className="flex min-h-11 items-center gap-2.5 px-4 py-1.5 text-left text-sm leading-snug -outline-offset-4 focus-visible:outline-ivory min-[380px]:text-[15px]">
                            <CouponIcon width={18} height={18} className="shrink-0 text-gold" />{text}
                        </button>
                    ) : <>
                    <button type="button" onClick={() => setOpen(true)} className="group flex min-w-0 flex-1 items-center gap-2.5 py-2.5 pl-3.5 text-left -outline-offset-4 focus-visible:outline-ivory">
                        <CouponIcon className="shrink-0 text-gold" />
                        <span className="min-w-0 text-sm leading-snug min-[380px]:text-[15px]">
                            {text}
                            <span className="block text-sm">
                                {next && applied && <><span className="text-gold">{applied}</span> · </>}
                                <span className="underline decoration-ivory/50 underline-offset-4 transition-colors group-hover:decoration-ivory">View all coupons</span>
                            </span>
                        </span>
                    </button>
                    <button type="button" onClick={close} aria-label="Close" className="flex size-11 shrink-0 items-center justify-center text-ivory/80 -outline-offset-4 transition-colors hover:text-ivory focus-visible:outline-ivory">
                        <CloseIcon width={18} height={18} />
                    </button>
                    </>}
                    {/* Said out loud when it changes; a button's words aren't. */}
                    <p role="status" className="sr-only">{next && applied ? `${applied}. ${text}` : text}</p>
                </aside>
            )}
            {open && <CouponList products={products} offers={offers} onClose={() => setOpen(false)} />}
        </>
    );
}
