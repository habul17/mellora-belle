import type { Request, Response, NextFunction } from "express"
import { prisma } from "../lib/prisma.js"

// The token says who logged in and with which session. Both are looked up on
// every admin request, so a logout, a new password or a lost admin role counts
// at once rather than when the token runs out.
export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
    const user = (req as any).user;

    if (!user || user.role !== "ADMIN") {
        return res.status(403).json({ error: "Admin access required" });
    }

    const session = typeof user.sessionId === "string"
        ? await prisma.refreshToken.findUnique({ where: { id: user.sessionId }, include: { user: { select: { role: true } } } })
        : null;

    // 401, so the page tries its cookie for a new token before asking for a login.
    if (!session || session.userId !== user.userId || session.revokedAt || session.expiresAt <= new Date()) {
        return res.status(401).json({ error: "Please log in again" });
    }
    if (session.user.role !== "ADMIN") {
        return res.status(403).json({ error: "Admin access required" });
    }

    next();
}
