import { prisma } from "./prisma.js"
import { releaseExpiredReservations } from "./releaseExpiredReservations.js"
import { nextOrderEmailAt, sendQueuedOrderEmails } from "./orderEmails.js"
import { nextShipmentAt, processShipments } from "./shipments.js"
import { catalogChanged } from "./catalogCache.js"
import { databaseReady } from "./migrations.js"
import { isDatabaseDown, reportFailure } from "./databaseDown.js"

// The background work: put back stock from unpaid checkouts, send order
// emails that are still owed, book packed orders with Shiprocket.
//
// It used to ask the database every minute, which kept it awake day and night
// and used up Neon's free hours (November and December 2026). Now each run
// looks up when the next piece of work is due and sleeps until then. A change
// made through the shop starts a run within a minute.
const TICK_MS = 60 * 1000;
// Even with nothing due, look this often, in case something was missed.
const LONGEST_WAIT_MS = 6 * 60 * 60 * 1000;
const RETRY_WHEN_DOWN_MS = 5 * 60 * 1000;
// Work still overdue after a run (Razorpay can't be reached, say) is tried
// again each minute, but only a few times: one stuck order must not keep the
// database awake all day.
const QUICK_RETRIES = 5;
const STUCK_WAIT_MS = 30 * 60 * 1000;

let nextRunAt = 0;
let running = false;
let overdueRuns = 0;

export function jobsSoon() {
    nextRunAt = 0;
}

// When the next run is due (for the tests).
export function jobsDueAt() {
    return nextRunAt;
}

// Logins and links that ran out are no use to anyone.
async function clearOldLogins() {
    const ranOut = { where: { expiresAt: { lte: new Date() } } };
    await prisma.refreshToken.deleteMany(ranOut);
    await prisma.passwordResetToken.deleteMany(ranOut);
    await prisma.loginCode.deleteMany(ranOut);
}

async function nextDueAt() {
    const [reservation, emailAt, shipmentAt] = await Promise.all([
        prisma.order.aggregate({ where: { status: "PENDING" }, _min: { reservedUntil: true } }),
        nextOrderEmailAt(),
        nextShipmentAt(),
    ]);
    const times = [reservation._min.reservedUntil, emailAt, shipmentAt].filter((at): at is Date => at !== null);
    return Math.min(...times.map((at) => at.getTime()), Date.now() + LONGEST_WAIT_MS);
}

export async function runJobsIfDue() {
    if (running || Date.now() < nextRunAt) return;
    running = true;
    // Set before the work, so a jobsSoon() during it isn't lost.
    nextRunAt = Infinity;

    const step = (what: string, work: () => Promise<unknown>) => work().catch((err) => {
        if (isDatabaseDown(err)) throw err;
        reportFailure(err, what);
    });

    try {
        if (!await databaseReady()) {
            nextRunAt = Math.min(nextRunAt, Date.now() + RETRY_WHEN_DOWN_MS);
            return;
        }
        await step("Reservation cleanup failed", async () => {
            if (await releaseExpiredReservations() > 0) catalogChanged();
        });
        await step("Sending queued emails failed", sendQueuedOrderEmails);
        await step("Processing shipments failed", processShipments);
        await step("Clearing old logins failed", clearOldLogins);
        const due = await nextDueAt();
        overdueRuns = due <= Date.now() ? overdueRuns + 1 : 0;
        nextRunAt = Math.min(nextRunAt, overdueRuns > QUICK_RETRIES ? Date.now() + STUCK_WAIT_MS : due);
    } catch (err) {
        reportFailure(err, "Background jobs failed");
        nextRunAt = Math.min(nextRunAt, Date.now() + RETRY_WHEN_DOWN_MS);
    } finally {
        running = false;
    }
}

export function startJobs() {
    setInterval(runJobsIfDue, TICK_MS);
}
