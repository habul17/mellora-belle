import { prisma } from "./prisma.js"

const add = (counts: Map<string, number>, items: { variantId: string; quantity: number }[]) => {
    for (const item of items) counts.set(item.variantId, (counts.get(item.variantId) ?? 0) + item.quantity);
    return counts;
};

// Pieces taken out of stock for this customer's own unpaid checkout. They can
// still have those: without counting them, someone who went back to their cart
// from the payment page saw their own last piece as "sold out". An expired hold
// counts too, as its stock is only given back when /checkout or the sweep does.
export async function heldFor(userId: string) {
    const items = await prisma.orderItem.findMany({
        where: { order: { userId, status: "PENDING" } },
        select: { variantId: true, quantity: true }
    });
    return add(new Map(), items);
}

// Pieces already taken out of stock that are still on the shelf: held for a
// checkout under way, or sold and not packed yet. Someone counting the shelf
// must leave them out.
export async function setAside() {
    const items = await prisma.orderItem.findMany({
        where: { order: { OR: [
            { status: { in: ["PENDING", "PAID"] } },
            { status: "CANCELLATION_REQUESTED", statusBeforeRequest: "PAID" }
        ] } },
        select: { variantId: true, quantity: true }
    });
    return add(new Map(), items);
}
