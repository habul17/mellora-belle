// The coupons (combo offers), sent along with GET /products. The admin's Offers
// page sets the amounts and switches them on.
import { shipping } from "./business"
import { formatPrice } from "./format"
import type { Product } from "./products"

export type Offer = { id: string; name: string; code: string; minItems: number; minCategories: number; discount: number };
export type OfferLine = { quantity: number; price: number; categoryId: string };

function count(lines: OfferLine[]) {
    return {
        items: lines.reduce((sum, line) => sum + line.quantity, 0),
        categories: new Set(lines.map((line) => line.categoryId)).size,
    };
}

// The saving to show in the cart. Checkout charges the one worked out by
// backend/src/lib/offers.ts, which must follow the same rule.
export function bestOffer(lines: OfferLine[], offers: Offer[]) {
    const { items, categories } = count(lines);
    const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);

    const best = offers
        .filter((offer) => items >= offer.minItems && categories >= offer.minCategories)
        .sort((a, b) => b.discount - a.discount)[0];

    const discount = best ? Math.min(best.discount, subtotal - 1) : 0;
    return best && discount > 0 ? { id: best.id, code: best.code, discount } : null;
}

// What's still missing from the cart for an offer.
export type Missing = { offer: Offer; items: number; categories: number; freeShipping: boolean };

function missingFor(offer: Offer, lines: OfferLine[]): Missing {
    const { items, categories } = count(lines);
    const newCategories = Math.max(0, offer.minCategories - categories);
    const need = Math.max(0, offer.minItems - items, newCategories);
    return {
        offer, items: need, categories: newCategories,
        // Shipping turns free on the way there.
        freeShipping: items < shipping.freeFromItems && items + need >= shipping.freeFromItems,
    };
}

// The closest offer that saves more than the cart does now. Null when there
// isn't one within two items.
export function offerNudge(lines: OfferLine[], offers: Offer[]): Missing | null {
    const now = bestOffer(lines, offers)?.discount ?? 0;
    return offers
        .filter((offer) => offer.discount > now)
        .map((offer) => missingFor(offer, lines))
        .filter(({ items }) => items > 0 && items <= 2)
        .sort((a, b) => a.items - b.items || b.offer.discount - a.offer.discount)[0] ?? null;
}

// "Add 1 more item", or for the offer that needs a mix, what kind. `newOnes`
// are the names of the categories the cart has nothing from; one or two are
// named when they're the only ones left.
export function whatToAdd({ offer, items, categories }: Missing, newOnes: string[]) {
    if (offer.minCategories <= 1 && items === offer.minItems) return `Add any ${items} items`;
    if (categories === 0 || offer.minCategories <= 1) return `Add ${items} more ${items === 1 ? "item" : "items"}`;
    if (categories === offer.minCategories) return newOnes.length === categories ? "Add 1 item from each" : `Add 1 item from any ${categories}`;
    if (categories === newOnes.length && categories <= 2) return `Add 1 item from ${newOnes.join(" and 1 from ")}`;
    return categories === 1 ? "Add 1 item from a new category" : `Add ${items} items from new categories`;
}

// "Add 1 more item for ₹50 off", "Add 1 more for ₹100 off + free shipping":
// short enough for one line on a phone.
export function nudgeText(missing: Missing, newOnes: string[]) {
    const saving = `${formatPrice(missing.offer.discount)} off`;
    if (!missing.freeShipping) return `${whatToAdd(missing, newOnes)} for ${saving}`;
    return `${missing.categories === 0 ? `Add ${missing.items} more` : whatToAdd(missing, newOnes)} for ${saving} + free shipping`;
}

// Every offer and where this cart stands with it, smallest saving first.
export function offerStates(lines: OfferLine[], offers: Offer[]) {
    const best = bestOffer(lines, offers);
    return [...offers].sort((a, b) => a.discount - b.discount || a.minItems - b.minItems).map((offer) => {
        const missing = missingFor(offer, lines);
        const state = offer.id === best?.id ? "applied" as const : missing.items === 0 ? "beaten" as const : "locked" as const;
        return { offer, missing, state };
    });
}

// "belle duo" and "Belle-Duo" are both BELLEDUO.
export const cleanCode = (typed: string) => typed.replace(/[^a-z0-9]/gi, "").toUpperCase();

// What to say about a code the customer typed. It can't change the price: the
// biggest coupon the cart qualifies for is always on already.
export function codeAnswer(code: string, lines: OfferLine[], offers: Offer[], products: Product[]) {
    const found = offerStates(lines, offers).find(({ offer }) => offer.code === code);
    if (!found) return { tone: "wrong" as const, text: "We don't have that code. Check the spelling." };

    const { offer, missing, state } = found;
    if (state === "applied") return { tone: "good" as const, text: `${code} is applied. You save ${formatPrice(bestOffer(lines, offers)!.discount)}.` };
    if (state === "beaten") return { tone: "good" as const, text: `You already have a bigger one: ${bestOffer(lines, offers)?.code}.` };
    if (possibleOffers([offer], products, lines).length === 0) return { tone: "wrong" as const, text: `${code} isn't available right now.` };
    return { tone: "almost" as const, text: `${whatToAdd(missing, notInCart(products, lines))} to use ${code}.` };
}

export const shipsFree = (offer: Offer) => offer.minItems >= shipping.freeFromItems;

// The categories to pick from, in the order the shop lists them: the ones with
// something in stock, and any this cart already has.
export function openCategories(products: Product[], lines: OfferLine[] = []) {
    const names = new Map<string, string>();
    for (const { categoryId, category, variants } of products) {
        const open = variants.some((v) => v.stockQuantity > 0) || lines.some((line) => line.categoryId === categoryId);
        if (open) names.set(categoryId, category?.name ?? "");
    }
    return [...names].map(([id, name]) => ({ id, name }));
}

export function notInCart(products: Product[], lines: OfferLine[]) {
    return openCategories(products).filter(({ id }) => !lines.some((line) => line.categoryId === id)).map(({ name }) => name);
}

// An offer needing four categories makes no sense in a shop that has three.
export function possibleOffers(offers: Offer[], products: Product[], lines: OfferLine[] = []) {
    const categories = openCategories(products, lines).length;
    return offers.filter((offer) => offer.minCategories <= categories);
}

// The line under a product's price. Only offers any items count towards: the
// one needing several categories can't be put as "buy any 4".
export function offerLine(offers: Offer[]) {
    const [first, ...more] = offers.filter((offer) => offer.minCategories <= 1).sort((a, b) => a.minItems - b.minItems);
    if (!first) return null;
    const line = `Buy any ${first.minItems} items and save ${formatPrice(first.discount)}.`;
    return more.some((offer) => offer.minItems > first.minItems && offer.discount > first.discount) ? `${line} More items save more.` : line;
}
