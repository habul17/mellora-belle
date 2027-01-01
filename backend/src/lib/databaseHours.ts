import { reportProblem } from "./monitoring.js"

// Neon's free plan stops the shop when its monthly hours are used up, which
// happened in November and December 2026. It allows about 13 hours awake a day,
// and we normally need one or two. So count them, and raise the alarm on the
// first bad day instead of finding out when the shop is down.
const STAYS_AWAKE_MS = 5 * 60 * 1000;
const ALERT_HOURS = 8;
const HOUR_MS = 60 * 60 * 1000;

let day = "";
let awakeMs = 0;
let lastAt = 0;
let alerted = false;

// Called for every query. After one, Neon stays awake for 5 more minutes.
export function databaseUsed(now = Date.now()) {
    const today = new Date(now).toISOString().slice(0, 10);
    if (today !== day) {
        if (day) console.log(`Database awake for about ${(awakeMs / HOUR_MS).toFixed(1)} hours on ${day}`);
        day = today;
        awakeMs = 0;
        alerted = false;
    }

    awakeMs += Math.min(now - lastAt, STAYS_AWAKE_MS);
    lastAt = now;

    if (!alerted && awakeMs > ALERT_HOURS * HOUR_MS) {
        alerted = true;
        reportProblem(`The database has been awake for ${ALERT_HOURS} hours today. The free plan only lasts the month at about 13 hours a day, so find out what keeps it awake.`, ["database-hours", day]);
    }
}
