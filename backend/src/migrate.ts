import dotenv from "dotenv"
import { applyMigrations } from "./lib/migrations.js"
import { isDatabaseDown } from "./lib/databaseDown.js"
import { prisma } from "./lib/prisma.js"

// The last step of a build (npm run build). A broken change fails the build,
// so the old version keeps running. A database that can't be reached doesn't:
// the new version goes live and updates the database once it's back.
dotenv.config();

try {
    await applyMigrations();
} catch (err) {
    if (!isDatabaseDown(err)) {
        console.error(err);
        process.exitCode = 1;
    } else {
        console.warn("The database can't be reached. The server will apply its changes once it's back.");
    }
} finally {
    await prisma.$disconnect();
}
