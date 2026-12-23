import { execFile } from "node:child_process"
import { readdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { prisma } from "./prisma.js"
import { isDatabaseDown, reportFailure } from "./databaseDown.js"

const BACKEND = fileURLToPath(new URL("../../", import.meta.url));

async function pendingMigrations() {
    const folders = (await readdir(`${BACKEND}prisma/migrations`, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    const [table] = await prisma.$queryRaw<{ found: boolean }[]>`SELECT to_regclass('_prisma_migrations') IS NOT NULL AS found`;
    if (!table?.found) return folders;

    const applied = await prisma.$queryRaw<{ migration_name: string }[]>`
        SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
    const done = new Set(applied.map((row) => row.migration_name));
    return folders.filter((name) => !done.has(name));
}

// Brings the database up to date with this version of the code. Throws if it
// can't: isDatabaseDown() tells "couldn't connect" from a broken migration.
export async function applyMigrations() {
    const pending = await pendingMigrations();
    if (pending.length === 0) return;

    console.log(`Applying ${pending.length} database change(s): ${pending.join(", ")}`);
    await promisify(execFile)(process.execPath, [`${BACKEND}node_modules/prisma/build/index.js`, "migrate", "deploy"], { cwd: BACKEND });
    console.log("Database is up to date.");
}

// Normally the build has already done it. But a build can happen while the
// database is off (Neon's free hours used up), and then the server finishes
// the job itself, at the first request after the database is back.
const RETRY_MS = 30 * 1000;
let ready = false;
let failedAt = 0;
let checking: Promise<boolean> | null = null;

export function databaseReady(): Promise<boolean> | boolean {
    if (ready) return true;
    if (Date.now() - failedAt < RETRY_MS) return false;

    checking ??= applyMigrations()
        .then(() => { ready = true; return true; })
        .catch((err) => {
            failedAt = Date.now();
            reportFailure(err, "Updating the database failed");
            return false;
        })
        .finally(() => { checking = null; });
    return checking;
}
