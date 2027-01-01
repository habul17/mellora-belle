import { isDatabaseDown } from "./databaseDown.js"

// Keeps the public lists (products, reels, the sitemap) in memory, so people
// and search engines looking around don't wake the database each time. On
// Neon's free plan the hours it's awake are what runs out.
//
// Anything that could change them goes through this server, which calls
// writeStarted/writeEnded around it, so a change shows at once. An edit made
// straight in the database shows within six hours. If the database can't be
// reached, the last copy is served so the shop can still be browsed.
const KEEP_MS = (process.env.CATALOG_CACHE_SECONDS ? Number(process.env.CATALOG_CACHE_SECONDS) : 6 * 60 * 60) * 1000;

type Entry = { at: number; version: number; value: unknown };

const entries = new Map<string, Entry>();
const loading = new Map<string, { version: number; promise: Promise<unknown> }>();
let version = 0;
let writing = 0;

export function writeStarted() {
    writing++;
}

export function writeEnded(changed = true) {
    writing--;
    if (changed) version++;
}

// For changes made outside a request (the clean-up job).
export function catalogChanged() {
    version++;
}

export async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const saved = entries.get(key);
    const settled = writing === 0 && KEEP_MS > 0;

    if (saved && settled && saved.version === version && Date.now() - saved.at < KEEP_MS) return saved.value as T;

    // Several visitors at once share one question to the database.
    const running = loading.get(key);
    if (running && settled && running.version === version) {
        return running.promise.catch((err) => {
            if (saved && isDatabaseDown(err)) return saved.value;
            throw err;
        }) as Promise<T>;
    }

    const mine = { version, promise: load() };
    loading.set(key, mine);

    try {
        const value = await mine.promise;
        // Something changed while it was being read: right for this visitor,
        // but not worth keeping.
        if (writing === 0 && version === mine.version) entries.set(key, { at: Date.now(), version, value });
        return value;
    } catch (err) {
        if (saved && isDatabaseDown(err)) return saved.value as T;
        throw err;
    } finally {
        if (loading.get(key) === mine) loading.delete(key);
    }
}
