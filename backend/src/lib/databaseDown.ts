import type { Response } from "express"
import { reportError } from "./monitoring.js"

// Told to visitors when the database can't be reached at all, as opposed to a
// fault in our own code.
export const SHOP_DOWN = "The shop is taking a short break. Please try again in a little while.";

// Prisma's codes for "couldn't connect", the network's own, and Postgres's
// classes 08 (connection) and 57P (shutting down). Neon answers "exceeded the
// quota" when the free plan's monthly hours are used up.
const DOWN_CODE = /^(P1001|P1002|P1008|P1017|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|08\w{3}|57P0\d)$/;
const DOWN_MESSAGE = /exceeded the .*quota|can't reach database|connection (terminated|refused|timed? ?out)|ECONNREFUSED|ETIMEDOUT|ENOTFOUND/i;

// Razorpay's and Shiprocket's connection errors look the same inside, so only
// errors that come from Prisma count.
export function isDatabaseDown(err: unknown): boolean {
    return err instanceof Error && /^(PrismaClient|DriverAdapterError)/.test(err.name) && saysDown(err);
}

function saysDown(err: unknown, depth = 0): boolean {
    if (!err || typeof err !== "object" || depth > 4) return false;
    const { code, originalCode, message, cause, meta } = err as Record<string, unknown>;
    if ([code, originalCode].some((c) => typeof c === "string" && DOWN_CODE.test(c))) return true;
    if (typeof message === "string" && DOWN_MESSAGE.test(message)) return true;
    const adapter = (meta as { driverAdapterError?: unknown } | undefined)?.driverAdapterError;
    return saysDown(cause, depth + 1) || saysDown(adapter, depth + 1);
}

// While the database is down every request fails the same way. One alert an
// hour says so without using up the month's alerts.
const ALERT_EVERY_MS = 60 * 60 * 1000;
let lastAlertAt = 0;

export function reportFailure(err: unknown, what?: string) {
    if (isDatabaseDown(err)) {
        if (Date.now() - lastAlertAt < ALERT_EVERY_MS) return;
        lastAlertAt = Date.now();
        reportError(err, "The database can't be reached, so the shop is down");
        return;
    }
    reportError(err, what);
}

// A route's last resort: the details go to the logs, the visitor gets a plain
// message. 503 when it's the database, so the site can say "back shortly".
export function sendFailure(res: Response, err: unknown, what?: string) {
    reportFailure(err, what);
    if (isDatabaseDown(err)) return res.status(503).json({ error: SHOP_DOWN });
    return res.status(500).json({ error: "Something went wrong" });
}
