import bcrypt from "bcrypt"
import { authenticator } from "otplib"
import { sendEmail } from "./email.js"
import { store } from "./store.js"
import { reportError, reportProblem } from "./monitoring.js"

// What guards the admin's login beyond the password itself. Counts live in
// memory, like the rate limits: fine for one server.

const WINDOW_MS = 15 * 60 * 1000;
const MAX_WRONG = 10;
const ALERT_AT = 5;

const wrong = new Map<string, { count: number; until: number }>();

// Wrong phone codes, counted for the account whatever address they come from.
// Only after the right password, so a stranger can't lock the admin out.
export function tooManyWrong(userId: string) {
    const seen = wrong.get(userId);
    return seen !== undefined && seen.until > Date.now() && seen.count >= MAX_WRONG;
}

export function countWrong(userId: string) {
    const seen = wrong.get(userId);
    const now = seen && seen.until > Date.now() ? seen : { count: 0, until: Date.now() + WINDOW_MS };
    now.count++;
    wrong.set(userId, now);
    if (now.count === ALERT_AT) {
        reportProblem("Someone past the admin's password, or using the admin pages, keeps typing a wrong code or password. If it isn't you, change the password.", ["admin-wrong-codes", String(now.until)]);
    }
}

export const clearWrong = (userId: string) => { wrong.delete(userId); };

// A code from the phone is good for about a minute and a half, but only once:
// one read over the owner's shoulder is no use after they've typed it.
const lastStep = new Map<string, number>();

export function useCode(userId: string, code: string, secret: string) {
    const delta = authenticator.checkDelta(code, secret);
    if (delta === null) return false;
    const step = Math.floor(Date.now() / 30_000) + delta;
    if (step <= (lastStep.get(userId) ?? 0)) return false;
    lastStep.set(userId, step);
    return true;
}

// Compared when the email isn't the admin's, so the answer takes as long
// either way and doesn't give away which email is.
const NOBODY = bcrypt.hashSync("nobody has this password", 10);

export async function passwordMatches(password: string, hash: string | null | undefined) {
    const matches = await bcrypt.compare(password, hash ?? NOBODY);
    return matches && Boolean(hash);
}

// Not awaited: the change is made whether or not the email goes out.
export function tellOwner(email: string, what: string) {
    sendEmail(email, `Your ${store.name} ${what}`,
        `<p>Your ${store.name} admin ${what}.</p>
        <p>If this was you, there's nothing to do. If it wasn't, use "Forgot password" on the admin log in page now, and tell your developer.</p>`
    ).catch((err) => reportError(err, "Security notice email failed"));
}
