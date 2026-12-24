// Combo offers, sent along with GET /products. The admin's Offers page sets
// the amounts and switches them on.
import { formatPrice } from "./format"
import type { Product } from "./products"

export type Offer = { id: string; name: string; minItems: number; minCategories: number; discount: number };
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
    return best && discount > 0 ? { name: best.name, discount } : null;
}

// "Add 1 more item to save ₹100", for the closest offer that saves more than
// the cart does now. Null when there isn't one within two items.
export function offerNudge(lines: OfferLine[], offers: Offer[]) {
    const { items, categories } = count(lines);
    const now = bestOffer(lines, offers)?.discount ?? 0;

    const next = offers
        .filter((offer) => offer.discount > now)
        .map((offer) => {
            const newCategories = Math.max(0, offer.minCategories - categories);
            return { offer, newCategories, need: Math.max(offer.minItems - items, newCategories) };
        })
        .filter(({ need }) => need > 0 && need <= 2)
        .sort((a, b) => a.need - b.need || b.offer.discount - a.offer.discount)[0];

    if (!next) return null;
    const saving = formatPrice(next.offer.discount);
    if (next.offer.minCategories > 1) {
        return next.newCategories === 1
            ? `Add 1 item from a category you haven't picked yet to save ${saving}.`
            : `Add ${next.need} items from categories you haven't picked yet to save ${saving}.`;
    }
    return `Add ${next.need} more ${next.need === 1 ? "item" : "items"} to save ${saving}.`;
}

// An offer needing four categories makes no sense in a shop that has three.
export function possibleOffers(offers: Offer[], products: Product[]) {
    const categories = new Set(products.map((product) => product.categoryId)).size;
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
