import { Prisma } from "../generated/prisma/client.js"
import { prisma } from "./prisma.js"
import { ProductAdminError } from "./productAdmin.js"

export type OfferRule = { id: string; name: string; code: string; minItems: number; minCategories: number; discount: number };
export type OfferLine = { quantity: number; price: number; categoryId: string };

// The one offer an order gets: the biggest saving it qualifies for. Offers
// never add up, and one order gets one offer however many items it has.
// frontend/src/lib/offers.ts shows the same sum in the cart; checkout charges
// this one.
export function bestOffer(lines: OfferLine[], offers: OfferRule[]) {
    const items = lines.reduce((sum, line) => sum + line.quantity, 0);
    const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
    const categories = new Set(lines.map((line) => line.categoryId)).size;

    const best = offers
        .filter((offer) => items >= offer.minItems && categories >= offer.minCategories)
        .sort((a, b) => b.discount - a.discount)[0];

    // Never the whole price: Razorpay can't take a payment of nothing.
    const discount = best ? Math.min(best.discount, subtotal - 1) : 0;
    return best && discount > 0 ? { code: best.code, discount } : null;
}

const RULE = { id: true, name: true, code: true, minItems: true, minCategories: true, discount: true } as const;

export function activeOffers(): Promise<OfferRule[]> {
    return prisma.offer.findMany({ where: { isActive: true }, select: RULE, orderBy: { minItems: "asc" } });
}

export function listAdminOffers() {
    return prisma.offer.findMany({ orderBy: { minItems: "asc" } });
}

export async function updateOffer(id: string, details: { code?: string | undefined; discount: number; isActive: boolean }) {
    const before = await prisma.offer.findUnique({ where: { id } });
    if (!before) throw new ProductAdminError(404, "Offer not found");

    const { code = before.code, discount, isActive } = details;
    try {
        return { before, offer: await prisma.offer.update({ where: { id }, data: { code, discount, isActive } }) };
    } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
            throw new ProductAdminError(409, "Another offer already uses that code");
        }
        throw err;
    }
}
