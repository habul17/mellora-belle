import { prisma } from "./prisma.js"

// A checkout holds its pieces for 15 minutes, and coming back to it holds them
// again. These stop one person keeping stock from everyone else without paying.

const HOLD_MS = (Number(process.env.RESERVATION_MINUTES) || 15) * 60 * 1000;
// The longest one order can keep its pieces, however often it's renewed.
const LONGEST_MS = 60 * 60 * 1000;
// All of one customer's unpaid holds in a day, added up.
const PER_DAY_MS = 4 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function holdUntil(createdAt = new Date()) {
    return new Date(Math.min(Date.now() + HOLD_MS, createdAt.getTime() + LONGEST_MS));
}

export async function heldTooLong(userId: string) {
    const unpaid = await prisma.order.findMany({
        where: { userId, status: "CANCELLED", paidAt: null, createdAt: { gt: new Date(Date.now() - DAY_MS) }, NOT: { payment: { status: "PAID" } } },
        select: { createdAt: true, reservedUntil: true },
    });
    const total = unpaid.reduce((sum, o) => sum + Math.max(0, Math.min(Date.now(), o.reservedUntil.getTime()) - o.createdAt.getTime()), 0);
    return total >= PER_DAY_MS;
}
