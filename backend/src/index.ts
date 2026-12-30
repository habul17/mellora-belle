import express from "express"
import dotenv from "dotenv"
import cors from "cors"
import bcrypt from "bcrypt"
import crypto from "node:crypto"
import { prisma } from "./lib/prisma.js"
import { Prisma } from "./generated/prisma/client.js"
import { requireAuth } from "./middleware/requireAuth.js"
import { requireAdmin } from "./middleware/requireAdmin.js"
import { emailButton, sendEmail } from "./lib/email.js"
import { releaseExpiredReservations, cancelAndReleaseStock } from "./lib/releaseExpiredReservations.js"
import { isServiceablePincode, itemCount, shippingCost } from "./lib/shipping.js"
import { getRazorpay, toPaise } from "./lib/razorpay.js"
import { markOrderPaid, reconcilePayment } from "./lib/confirmPayment.js"
import { sendQueuedOrderEmails } from "./lib/orderEmails.js"
import { orderViewInclude, adminOrderViewInclude, toOrderView, toAdminOrderView } from "./lib/orderView.js"
import { statusBefore, describeStatus } from "./lib/orderStatus.js"
import { OrderRequestError, requestCancellation, requestReturn, cancelOrder, declineRequest, markReturned, markReplaced, markRefunded } from "./lib/orderRequests.js"
import { normalizeEmail, isValidEmail, passwordProblem, findUserByEmail, startSession, refreshSession, endSession } from "./lib/auth.js"
import { LoginCodeError, sendLoginCode, verifyLoginCode } from "./lib/loginCodes.js"
import { authenticator } from "otplib"
import { clearWrong, countWrong, passwordMatches, tellOwner, tooManyWrong, useCode } from "./lib/adminLogin.js"
import { heldTooLong, holdUntil } from "./lib/holds.js"
import QRCode from "qrcode"
import { sendFailure, SHOP_DOWN } from "./lib/databaseDown.js"
import { cached, writeEnded, writeStarted } from "./lib/catalogCache.js"
import { jobsSoon, startJobs } from "./lib/jobs.js"
import { databaseReady } from "./lib/migrations.js"
import { activeOffers, bestOffer, listAdminOffers, updateOffer } from "./lib/offers.js"
import { previewHtml } from "./lib/preview.js"
import { ordersCsv } from "./lib/orderExport.js"
import helmet from "helmet"
import { checkEnv } from "./lib/env.js"
import { readBody, twoFactorSetupBody, twoFactorConfirmBody, loginBody, loginCodeBody, verifyLoginCodeBody, forgotPasswordBody, resetPasswordBody, addToCartBody, updateCartItemBody, stockBody, productBody, newProductBody, offerBody, addSizeBody, categoryBody, reelBody, checkoutBody, cancelRequestBody, returnRequestBody, declineBody, refundBody, orderStatusBody, razorpayWebhookBody, courierWebhookBody, MAX_PER_ITEM, MAX_PER_ORDER } from "./lib/validate.js"
import { loginLimits, loginCodeLimits, verifyLoginCodeLimit, forgotPasswordLimits, resetPasswordLimit, refreshLimit, checkoutLimit, paymentLimit, orderRequestLimit } from "./lib/rateLimits.js"
import { canUploadPhotos, photoUpload } from "./lib/photoUpload.js"
import { sitemapXml } from "./lib/seo.js"
import { audit } from "./lib/audit.js"
import { checkShiprocketLogin, shiprocketEnabled } from "./lib/shiprocket.js"
import { queueBooking, stopBooking, retryShipment, processShipmentsSoon, applyCourierUpdate, parseShiprocketTime, ShipmentActionError } from "./lib/shipments.js"
import { ProductAdminError, createProduct, updateProduct, addSize, createCategory, listAdminProducts } from "./lib/productAdmin.js"
import { heldFor, setAside } from "./lib/heldStock.js"
import { listReels, listAdminReels, createReel, deleteReel } from "./lib/reels.js"
import { siteOrigins, siteUrl } from "./lib/site.js"
import { startMonitoring, monitoringOn, reportError, reportProblem, sendTestAlert } from "./lib/monitoring.js"


dotenv.config();
checkEnv();
startMonitoring();

// Accept the code before and after the current one too (a 90-second window),
// so a phone clock a few seconds out doesn't lock the admin out.
authenticator.options = { window: 1 };

const app = express();

// Three of the hosting's own machines stand between a visitor and the app
// (seen live, 24 Dec 2026). Trusting exactly those makes req.ip the visitor's
// address, for the rate limits. Fewer: everyone shares one limit. More: a
// visitor could pick their address with a fake X-Forwarded-For header.
app.set("trust proxy", 3);

// Standard security headers (no sniffing, no framing, HSTS, no X-Powered-By).
app.use(helmet());

app.use(express.json({
    limit: "100kb",
    // Razorpay signs the exact bytes it sends. Re-stringifying the parsed
    // object would not reliably reproduce them, so keep the original buffer.
    verify: (req, _res, buf) => {
        (req as any).rawBody = buf;
    }
}));

// credentials: the browser may send and receive the refresh cookie, but only
// for the shop's own address(es) in FRONTEND_URL.
app.use(cors({ origin: siteOrigins(), credentials: true }))

// A shared link's preview (see lib/preview.ts). Before the database check, so
// that a link shared while the database is off still shows the shop.
app.get("/preview/products/:slug", async (req, res) => {
    const product = await publicCatalog()
        .then(({ products }) => products.find((p) => p.slug === req.params.slug) ?? null)
        .catch(() => null);
    res.set("Cache-Control", "no-store").type("html").send(previewHtml(product));
})

// Everything but /health needs the database, up to date with this code.
app.use(async (req, res, next) => {
    if (req.path === "/health" || await databaseReady()) return next();
    res.status(503).json({ error: SHOP_DOWN });
})

// Any request that can change something: the saved product list is out of
// date afterwards, and there may be background work (a hold to expire, an
// email to send).
const NOT_THE_SHOP = /^\/(login|login-code|forgot-password|reset-password|auth|cart)(\/|$)/i;

app.use((req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    if (NOT_THE_SHOP.test(req.path)) {
        // Logging in or filling a cart changes nothing the shop shows. Counting
        // it would let anyone empty the saved list, and wake the database.
        res.once("close", () => { if (res.statusCode < 400) jobsSoon(); });
        return next();
    }
    writeStarted();
    res.once("close", () => {
        // Refused at the door (bots trying random addresses): nothing changed.
        const refused = [401, 403, 404, 429].includes(res.statusCode) || (res.statusCode === 400 && req.path.startsWith("/webhooks/"));
        writeEnded(!refused);
        if (res.statusCode < 400) jobsSoon();
    });
    next();
})

// The refresh cookie goes along with any request to /auth, even one another
// site triggers. A custom header can't be added cross-site without a CORS
// preflight, which only FRONTEND_URL passes, so requiring it keeps other
// sites from using or ending a visitor's session.
function fromOurSite(req: express.Request) {
    return req.get("x-requested-with") === "mellora-belle";
}

// Every :id in a path is a database id (a cuid, 25 characters). Anything
// else can't match a row, so it's refused before a query is made.
app.param("id", (req, res, next, id) => {
    if (typeof id !== "string" || !/^[a-z0-9]{1,64}$/i.test(id)) {
        return res.status(404).json({ error: "Not found" });
    }
    next();
});

// Password login, for the admin only (with the authenticator code once 2FA is
// on). Customers log in with an emailed code instead, below.
app.post("/login", ...loginLimits, async (req, res) => {
    const body = readBody(loginBody, req, res);
    if (!body) return;
    const email = normalizeEmail(body.email);
    const { password } = body;

    try {
        const user = await findUserByEmail(email);

        const admin = user?.role === "ADMIN" ? user : null;

        if (!await passwordMatches(password, admin?.passwordHash) || !admin) {
            return res.status(401).json({ error: "Invalid email or password" });
        }

        if (admin.totpSecret) {
            if (!body.totpCode) {
                return res.status(401).json({ error: "2FA code required" });
            }
            if (tooManyWrong(admin.id)) {
                return res.status(429).json({ error: "Too many wrong codes. Please wait 15 minutes and try again." });
            }
            if (!useCode(admin.id, body.totpCode, admin.totpSecret)) {
                countWrong(admin.id);
                return res.status(401).json({ error: "Invalid 2FA code" });
            }
            clearWrong(admin.id);
        }

        const accessToken = await startSession(res, admin);
        res.json({ accessToken });
    } catch (err) {
        sendFailure(res, err);
    }
})

// Customer login, step 1 of 2: email a 6-digit code. Any valid email gets
// one, account or not, so this can't be used to find out who shops here.
app.post("/login-code", ...loginCodeLimits, async (req, res) => {
    const body = readBody(loginCodeBody, req, res);
    if (!body) return;
    const email = normalizeEmail(body.email);

    if (!isValidEmail(email)) {
        return res.status(400).json({ error: "Enter a valid email address" });
    }

    try {
        await sendLoginCode(email);
        res.json({ message: "Code sent" });
    } catch (err) {
        if (err instanceof LoginCodeError) {
            return res.status(err.httpStatus).json({ error: err.message });
        }
        sendFailure(res, err);
    }
})

// Step 2 of 2: the code logs the customer in, and the first time it also
// creates their account, so a new customer carries straight on to checkout.
app.post("/login-code/verify", verifyLoginCodeLimit, async (req, res) => {
    const body = readBody(verifyLoginCodeBody, req, res);
    if (!body) return;
    const email = normalizeEmail(body.email);

    try {
        const user = await verifyLoginCode(email, body.code);
        const accessToken = await startSession(res, user);
        res.json({ accessToken });
    } catch (err) {
        if (err instanceof LoginCodeError) {
            return res.status(err.httpStatus).json({ error: err.message });
        }
        sendFailure(res, err);
    }
})

app.post("/forgot-password", ...forgotPasswordLimits, async (req, res) => {
    const body = readBody(forgotPasswordBody, req, res);
    if (!body) return;
    const email = normalizeEmail(body.email);

    try {
        const user = email ? await findUserByEmail(email) : null;

        // Only the admin has a password to reset.
        if (!user || user.role !== "ADMIN") {
            return res.json({ message: "If that email exists, a reset link has been sent" });
        }

        const rawToken = crypto.randomBytes(32).toString("hex");
        const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

        await prisma.passwordResetToken.create({
            data: {
                tokenHash,
                userId: user.id,
                expiresAt: new Date(Date.now() + 15 * 60 * 1000),
            }
        })

        const resetLink = `${siteUrl()}/reset-password?token=${rawToken}`;

        // Not awaited, and a failure is only logged: taking longer or showing
        // an error for the admin's email would tell anyone which one it is.
        sendEmail(
            user.email,
            "Reset your Mellora Belle password",
            `<p>Tap the button to choose a new password. It works for 15 minutes.</p>
            ${emailButton(resetLink, "Reset password")}
            <p>If you didn't ask for this, you can ignore this email.</p>`
        ).catch((err) => reportError(err, "Password reset email failed"));

        res.json({ message: "If that email exists, a reset link has been sent" })

    } catch (err) {
        sendFailure(res, err);
    }
})

// Trades the httpOnly refresh cookie for a fresh access token, so a customer
// isn't logged out every 15 minutes.
app.post("/auth/refresh", refreshLimit, async (req, res) => {
    if (!fromOurSite(req)) {
        return res.status(403).json({ error: "Forbidden" });
    }
    res.set("Cache-Control", "no-store");

    try {
        const accessToken = await refreshSession(req, res);
        if (!accessToken) {
            return res.status(401).json({ error: "Please log in again" });
        }
        res.json({ accessToken });
    } catch (err) {
        sendFailure(res, err);
    }
})

app.post("/auth/logout", async (req, res) => {
    if (!fromOurSite(req)) {
        return res.status(403).json({ error: "Forbidden" });
    }

    try {
        await endSession(req, res);
        res.json({ message: "Logged out" });
    } catch (err) {
        sendFailure(res, err);
    }
})

// Whether the admin's login asks for an authenticator code.
app.get("/admin/2fa", requireAuth, requireAdmin, async (req, res) => {
    const userId = (req as any).user.userId;
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { totpSecret: true } });
    res.json({ enabled: Boolean(user.totpSecret) });
})

// The Security page's "Send a test alert": proves the whole path, from this
// server to Sentry to the email in the shop's inbox.
app.post("/admin/test-alert", requireAuth, requireAdmin, async (req, res) => {
    if (!monitoringOn()) {
        return res.status(503).json({ error: "Alerts aren't switched on: SENTRY_DSN isn't set on the server." });
    }
    const problem = await sendTestAlert();
    if (problem) return res.status(502).json({ error: problem });
    res.json({ message: "Sentry has it. The email should arrive within a few minutes." });
})

// Step 1 of 2: a new secret to scan. It isn't used for logging in until step 2
// proves the phone has it, so a failed scan can't lock the admin out. Running
// this again (a new phone) leaves the current authenticator working until then.
// Asks for the password, and the current code if there is one: being logged in
// isn't enough, or a borrowed laptop could move the codes to another phone.
app.post("/admin/2fa/setup", requireAuth, requireAdmin, async (req, res) => {
    const body = readBody(twoFactorSetupBody, req, res);
    if (!body) return;
    const secret = authenticator.generateSecret();
    const userId = (req as any).user.userId;

    try {
        const current = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
        if (tooManyWrong(userId)) {
            return res.status(429).json({ error: "Too many wrong tries. Please wait 15 minutes and try again." });
        }
        if (!await passwordMatches(body.password, current.passwordHash)) {
            countWrong(userId);
            return res.status(400).json({ error: "That password isn't right." });
        }
        if (current.totpSecret && !useCode(userId, body.code ?? "", current.totpSecret)) {
            countWrong(userId);
            return res.status(400).json({ error: "That code didn't work. Each code works once, so wait for the next one in your app." });
        }

        const user = await prisma.user.update({
            where: { id: userId },
            data: { totpPendingSecret: secret }
        });

        const otpauthUrl = authenticator.keyuri(user.email, "Mellora Belle", secret);
        const qrCodeImage = await QRCode.toDataURL(otpauthUrl);

        await audit(userId, "2fa.setup-started", "User", userId);
        res.json({ secret, qrCodeImage });

    } catch (err) {
        sendFailure(res, err);
    }
})

// Step 2 of 2: a code from the newly scanned authenticator switches it on.
app.post("/admin/2fa/confirm", requireAuth, requireAdmin, async (req, res) => {
    const userId = (req as any).user.userId;
    const body = readBody(twoFactorConfirmBody, req, res);
    if (!body) return;

    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

    if (!user.totpPendingSecret) {
        return res.status(400).json({ error: "Start the set-up again: there's no new authenticator waiting to be confirmed." });
    }

    if (!authenticator.verify({ token: body.code, secret: user.totpPendingSecret })) {
        return res.status(400).json({ error: "That code didn't match. Type the newest code your app shows, and check your phone's clock is set automatically." });
    }

    // Compare-and-set, so a second confirm with a stale secret can't win.
    const switched = await prisma.user.updateMany({
        where: { id: userId, totpPendingSecret: user.totpPendingSecret },
        data: { totpSecret: user.totpPendingSecret, totpPendingSecret: null }
    });
    if (switched.count === 0) {
        return res.status(409).json({ error: "The set-up changed while you were confirming it. Please start again." });
    }

    await audit(userId, "2fa.enabled", "User", userId);
    tellOwner(user.email, "two-factor login was changed");
    res.json({ enabled: true });
})

app.post("/reset-password", resetPasswordLimit, async (req, res) => {
    const body = readBody(resetPasswordBody, req, res);
    if (!body) return;
    const { token, newPassword } = body;

    const problem = passwordProblem(newPassword);
    if (problem) {
        return res.status(400).json({ error: problem });
    }

    try {
        const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

        const resetToken = await prisma.passwordResetToken.findUnique({
            where: { tokenHash }
        })

        if (!resetToken) {
            return res.status(400).json({ error: "Invalid or expired token" });
        }

        if (resetToken.expiresAt < new Date()) {
            return res.status(400).json({ error: "Invalid or expired token" })
        }

        const passwordHash = await bcrypt.hash(newPassword, 10);

        const reset = await prisma.$transaction(async (tx) => {
            // Claiming the token by deleting it means two clicks on the same
            // link can't both change the password.
            const claimed = await tx.passwordResetToken.deleteMany({ where: { id: resetToken.id } });
            if (claimed.count === 0) return false;

            await tx.user.update({
                where: { id: resetToken.userId },
                data: { passwordHash }
            });

            // Any other reset links sent earlier are now useless, and anyone
            // logged in with the old password is logged out everywhere.
            await tx.passwordResetToken.deleteMany({ where: { userId: resetToken.userId } });
            await tx.refreshToken.updateMany({
                where: { userId: resetToken.userId, revokedAt: null },
                data: { revokedAt: new Date() },
            });
            return true;
        });

        if (!reset) {
            return res.status(400).json({ error: "Invalid or expired token" });
        }

        const owner = await prisma.user.findUnique({ where: { id: resetToken.userId }, select: { email: true } });
        if (owner) tellOwner(owner.email, "password was changed");

        res.json({ message: "Password reset Successful " })

    } catch (err) {
        sendFailure(res, err);
    }
})

// Only products switched on (isActive) are for sale. One that's switched off
// disappears from the shop, its page and the sitemap, but old orders keep it.
// The offers come along so the cart can show the saving.
const publicCatalog = () => cached("catalog", async () => {
    const [products, offers] = await Promise.all([
        prisma.product.findMany({
            where: { isActive: true },
            include: { category: true, variants: true },
            orderBy: { name: "asc" }
        }),
        activeOffers(),
    ]);
    return { products, offers };
});

app.get("/products", async (req, res) => {

    res.json(await publicCatalog());
})

app.get("/products/:slug", async (req, res) => {

    const { products } = await publicCatalog();
    const getProduct = products.find((product) => product.slug === req.params.slug);

    if (!getProduct) {
        return res.status(404).json({
            error: "Product not found"
        })
    }

    res.json({
        product: getProduct
    })
})

// The Stock and Products pages list every product, including ones switched off.
app.get("/admin/products", requireAuth, requireAdmin, async (req, res) => {
    const [[products, categories], aside] = await Promise.all([listAdminProducts(), setAside()]);
    res.json({ products, categories, canUpload: canUploadPhotos(), setAside: Object.fromEntries(aside) });
})

// Permission for the admin's browser to send one photo to Cloudinary.
app.post("/admin/photo-upload", requireAuth, requireAdmin, (req, res) => {
    const upload = photoUpload();
    if (!upload) return res.status(404).json({ error: "Photo upload isn't set up yet. Paste a link instead." });
    res.set("Cache-Control", "no-store").json(upload);
})

// The Products page's saves: known problems go back as a message to show.
function productAdminFailed(res: express.Response, err: unknown) {
    if (err instanceof ProductAdminError) {
        return res.status(err.httpStatus).json({ error: err.message });
    }
    sendFailure(res, err);
}

app.post("/admin/products", requireAuth, requireAdmin, async (req, res) => {
    const body = readBody(newProductBody, req, res);
    if (!body) return;

    try {
        const product = await createProduct(body);
        await audit((req as any).user.userId, "product.create", "Product", product.id, {
            name: product.name, basePrice: product.basePrice, isActive: product.isActive,
            sizes: body.sizes.map((s) => `${s.size}:${s.stockQuantity}`),
        });
        res.status(201).json({ product });
    } catch (err) {
        productAdminFailed(res, err);
    }
})

app.patch("/admin/products/:id", requireAuth, requireAdmin, async (req, res) => {
    const body = readBody(productBody, req, res);
    if (!body) return;
    const id = req.params.id;

    if (!id || Array.isArray(id)) return res.status(400).json({ error: "Invalid id" });

    try {
        const { product, changes } = await updateProduct(id, body);
        if (Object.keys(changes).length > 0) {
            await audit((req as any).user.userId, "product.update", "Product", id, changes as Prisma.InputJsonValue);
        }
        res.json({ product });
    } catch (err) {
        productAdminFailed(res, err);
    }
})

app.post("/admin/products/:id/sizes", requireAuth, requireAdmin, async (req, res) => {
    const body = readBody(addSizeBody, req, res);
    if (!body) return;
    const id = req.params.id;

    if (!id || Array.isArray(id)) return res.status(400).json({ error: "Invalid id" });

    try {
        const variant = await addSize(id, body.size, body.stockQuantity);
        await audit((req as any).user.userId, "product.size.add", "Product", id, { size: variant.size, sku: variant.sku, stockQuantity: variant.stockQuantity });
        res.status(201).json({ variant });
    } catch (err) {
        productAdminFailed(res, err);
    }
})

app.post("/admin/categories", requireAuth, requireAdmin, async (req, res) => {
    const body = readBody(categoryBody, req, res);
    if (!body) return;

    try {
        const category = await createCategory(body.name);
        await audit((req as any).user.userId, "category.create", "Category", category.id, { name: category.name });
        res.status(201).json({ category });
    } catch (err) {
        productAdminFailed(res, err);
    }
})

app.get("/admin/offers", requireAuth, requireAdmin, async (req, res) => {
    res.json({ offers: await listAdminOffers() });
})

app.patch("/admin/offers/:id", requireAuth, requireAdmin, async (req, res) => {
    const body = readBody(offerBody, req, res);
    if (!body) return;
    const id = req.params.id;

    if (!id || Array.isArray(id)) return res.status(400).json({ error: "Invalid id" });

    try {
        const { before, offer } = await updateOffer(id, body);
        await audit((req as any).user.userId, "offer.update", "Offer", id, {
            name: offer.name,
            code: { from: before.code, to: offer.code },
            discount: { from: before.discount, to: offer.discount },
            isActive: { from: before.isActive, to: offer.isActive },
        });
        res.json({ offer });
    } catch (err) {
        productAdminFailed(res, err);
    }
})

// The home page's reels, newest first.
app.get("/reels", async (req, res) => {
    res.json({ reels: await cached("reels", listReels) });
})

app.get("/admin/reels", requireAuth, requireAdmin, async (req, res) => {
    res.json({ reels: await listAdminReels() });
})

app.post("/admin/reels", requireAuth, requireAdmin, async (req, res) => {
    const body = readBody(reelBody, req, res);
    if (!body) return;

    try {
        const reel = await createReel(body);
        await audit((req as any).user.userId, "reel.create", "Reel", reel.id, { instagramUrl: reel.instagramUrl, product: reel.product?.name ?? null });
        res.status(201).json({ reel });
    } catch (err) {
        productAdminFailed(res, err);
    }
})

app.delete("/admin/reels/:id", requireAuth, requireAdmin, async (req, res) => {
    const id = req.params.id;

    if (!id || Array.isArray(id)) return res.status(400).json({ error: "Invalid id" });

    try {
        const reel = await deleteReel(id);
        await audit((req as any).user.userId, "reel.delete", "Reel", id, { instagramUrl: reel.instagramUrl, videoUrl: reel.videoUrl });
        res.json({ deleted: true });
    } catch (err) {
        productAdminFailed(res, err);
    }
})

app.patch("/variants/:id/stock", requireAuth, requireAdmin, async (req, res) => {
    const body = readBody(stockBody, req, res);
    if (!body) return;
    const { stockQuantity, seen } = body;
    const id = req.params.id;

    if (!id || Array.isArray(id)) return res.status(400).json({
        error: "Invalid id"
    })

    try {
        // The number typed in replaces what's there, unless an order changed it
        // while the page was open: writing over that would sell the same piece
        // twice. The audit log keeps the old value.
        const before = await prisma.variant.findUnique({ where: { id }, select: { stockQuantity: true } });
        const saved = await prisma.variant.updateMany({
            where: { id, ...(seen !== undefined && { stockQuantity: seen }) },
            data: { stockQuantity }
        });
        const updatedVariant = await prisma.variant.findUnique({ where: { id } });
        if (!updatedVariant) return res.status(404).json({ error: "Variant not found" });
        if (saved.count === 0) {
            return res.status(409).json({
                error: `An order changed this while the page was open. There are now ${updatedVariant.stockQuantity}. Check your number, then save again.`,
                variant: updatedVariant
            });
        }
        await audit((req as any).user.userId, "stock.set", "Variant", id, { from: before?.stockQuantity ?? null, to: stockQuantity });
        res.json({ variant: updatedVariant });
    } catch (err) {
        sendFailure(res, err);
    }
})

app.post("/cart/items", requireAuth, async (req, res) => {
    const userId = (req as any).user.userId;
    const body = readBody(addToCartBody, req, res);
    if (!body) return;
    const { variantId, quantity } = body;

    try {
        const cart = await prisma.cart.upsert({
            where: { userId },
            update: {},
            create: { userId }
        })

        const variant = await prisma.variant.findUnique({ where: { id: variantId }, include: { product: true } });

        if (!variant || !variant.product.isActive) {
            return res.status(404).json({ error: "Sorry, this item is no longer available" });
        }

        // Added only if the line is still as it was read, or several taps at the
        // same moment could each pass the limits. Otherwise: read it again.
        let cartItem = null;
        for (let attempt = 0; !cartItem && attempt < 5; attempt++) {
            const existingItem = await prisma.cartItem.findUnique({
                where: { cartId_variantId: { cartId: cart.id, variantId } }
            });

            const newQuantity = (existingItem?.quantity ?? 0) + quantity;

            if (newQuantity > MAX_PER_ITEM) {
                return res.status(400).json({ error: `You can order up to ${MAX_PER_ITEM} of each item` });
            }

            const available = variant.stockQuantity + ((await heldFor(userId)).get(variantId) ?? 0);
            if (available < newQuantity) {
                const inCart = existingItem?.quantity ?? 0;
                return res.status(400).json({
                    error: available <= 0 ? "Sorry, this size just sold out"
                        : inCart >= available ? `We only have ${available} in this size, and ${available === 1 ? "it's" : "they're"} already in your cart.`
                        : `Only ${available} left in this size`
                })
            }

            if (existingItem) {
                const { count } = await prisma.cartItem.updateMany({ where: { id: existingItem.id, quantity: existingItem.quantity }, data: { quantity: newQuantity } });
                if (count > 0) cartItem = { ...existingItem, quantity: newQuantity };
            } else {
                const { count } = await prisma.cartItem.createMany({ data: [{ cartId: cart.id, variantId, quantity }], skipDuplicates: true });
                if (count > 0) cartItem = await prisma.cartItem.findUnique({ where: { cartId_variantId: { cartId: cart.id, variantId } } });
            }
        }
        if (!cartItem) return res.status(409).json({ error: "Your cart was changing at the same moment. Please try again." });

        res.json({ cartItem });

    } catch (err) {
        sendFailure(res, err);

    }
})

app.get("/cart", requireAuth, async (req, res) => {
    const userId = (req as any).user.userId;

    try {
        const cart = await prisma.cart.findUnique({
            where: { userId },
            include: {
                items: {
                    include: {
                        variant: {
                            include: { product: true }
                        }
                    },
                    // Without this a changed line can jump to the end.
                    orderBy: { id: "asc" }
                }
            }
        });

        if (!cart || cart.items.length === 0) {
            return res.json({ cart: { items: [] } });
        }

        const held = await heldFor(userId);
        for (const { variant } of cart.items) variant.stockQuantity += held.get(variant.id) ?? 0;

        res.json({ cart });

    } catch (err) {
        sendFailure(res, err);
    }
})

app.patch("/cart/items/:id", requireAuth, async (req, res) => {
    const userId = (req as any).user.userId;
    const id = req.params.id;
    const body = readBody(updateCartItemBody, req, res);
    if (!body) return;
    const { quantity } = body;

    if (!id || Array.isArray(id)) return res.status(400).json({ error: "Invalid id" });

    try {
        const cartItem = await prisma.cartItem.findUnique({
            where: { id },
            include: { cart: true }
        });

        if (!cartItem || cartItem.cart.userId !== userId) {
            return res.status(404).json({ error: "Cart item not found" });
        }

        const variant = await prisma.variant.findUnique({ where: { id: cartItem.variantId } });

        // Only more needs stock. Going down is always allowed, or a customer
        // whose size sold down below their quantity couldn't step it back.
        if (variant && quantity > cartItem.quantity) {
            const available = variant.stockQuantity + ((await heldFor(userId)).get(variant.id) ?? 0);
            if (available < quantity) return res.status(400).json({ error: available <= 0 ? "Sorry, this size just sold out" : `Only ${available} left in this size` });
        }

        const updatedItem = await prisma.cartItem.update({
            where: { id },
            data: { quantity }
        });

        res.json({ cartItem: updatedItem });

    } catch (err) {
        sendFailure(res, err);
    }

});

app.delete("/cart/items/:id", requireAuth, async (req, res) => {
    const userId = (req as any).user.userId;
    const id = req.params.id;

    if (!id || Array.isArray(id)) return res.status(400).json({ error: "Invalid id" });

    try {
        const cartItem = await prisma.cartItem.findUnique({
            where: { id },
            include: { cart: true }
        });

        if (!cartItem || cartItem.cart.userId !== userId) {
            return res.status(404).json({ error: "Cart item not found" });
        }

        await prisma.cartItem.delete({ where: { id } });

        res.json({ message: "Item removed from cart" });

    } catch (err) {
        sendFailure(res, err);
    }
});

// Opening a bank app and approving a payment can take this long. A hold with
// less left is started again when they tap Pay.
const TIME_TO_PAY_MS = 5 * 60 * 1000;

// A pending order is a snapshot of the cart taken when checkout started.
// If the cart has changed since, that snapshot is stale and must be rebuilt.
function sameContents(
    orderItems: { variantId: string; quantity: number }[],
    cartItems: { variantId: string; quantity: number }[]
) {
    if (orderItems.length !== cartItems.length) return false;

    const key = (items: { variantId: string; quantity: number }[]) =>
        items.map((i) => `${i.variantId}:${i.quantity}`).sort().join("|");

    return key(orderItems) === key(cartItems);
}

// What the combo offers look at: a cart line, or an order line with the price
// it was placed at.
function offerLines(items: { quantity: number; price?: number; variant: { priceOverride: number | null; product: { basePrice: number; categoryId: string } } }[]) {
    return items.map((item) => ({
        quantity: item.quantity,
        price: item.price ?? item.variant.priceOverride ?? item.variant.product.basePrice,
        categoryId: item.variant.product.categoryId,
    }));
}

app.post("/checkout", requireAuth, checkoutLimit, async (req, res) => {
    const userId = (req as any).user.userId;
    const body = readBody(checkoutBody, req, res);
    if (!body) return;
    const { fullName, phone, addressLine1, addressLine2, city, state, pincode } = body;

    if (!isServiceablePincode(pincode)) {
        return res.status(400).json({ error: "Sorry, we don't deliver to this pincode yet" });
    }

    try {
        await releaseExpiredReservations();

        const cart = await prisma.cart.findUnique({
            where: { userId },
            include: {
                items: {
                    include: {
                        variant: { include: { product: true } }
                    }
                }
            }
        });

        const cartItems = cart?.items ?? [];

        const existingOrder = await prisma.order.findFirst({
            where: {
                userId,
                status: "PENDING",
                reservedUntil: { gt: new Date() }
            },
            include: { items: { include: { variant: { include: { product: true } } } }, payment: true }
        });

        if (existingOrder) {
            // Likewise an offer switched on or off, or changed, meanwhile.
            const offerNow = bestOffer(offerLines(existingOrder.items), await activeOffers());
            const discountChanged = (offerNow?.discount ?? 0) !== existingOrder.discount;
            const contentsChanged = cartItems.length > 0 && !sameContents(existingOrder.items, cartItems);
            // A new address can land in another shipping zone. If the payment
            // window was already opened, its Razorpay order is for the old
            // total, so the order is rebuilt rather than edited.
            const shippingChanged =
                shippingCost(itemCount(existingOrder.items), String(pincode)) !== existingOrder.shippingCost;

            // Renewed so often that there's no longer time to pay.
            const renewed = holdUntil(existingOrder.createdAt);
            const usedUp = renewed.getTime() - Date.now() < TIME_TO_PAY_MS;

            if (contentsChanged || ((shippingChanged || discountChanged || usedUp) && cartItems.length > 0)) {
                // The cart, the shipping or the offer changed after checkout started, so
                // the reservation no longer matches what the customer expects
                // to pay for. Give the stale stock back and build a fresh order below.
                // Unless its payment went through a moment ago and we haven't
                // been told yet: then a second order would charge them twice.
                if (existingOrder.payment) {
                    const paid = await reconcilePayment(existingOrder.payment)
                        .catch((err) => { reportError(err, "Checking an earlier payment failed"); return null; });
                    if (paid) {
                        return res.status(409).json({ error: `Your payment for order #${existingOrder.number} went through, so it's already placed. You'll find it under Orders.` });
                    }
                }
                await cancelAndReleaseStock(existingOrder);
            } else if (shippingChanged) {
                return res.status(400).json({ error: "Your cart is empty" });
            } else {
                const updatedOrder = await prisma.order.update({
                    where: { id: existingOrder.id, status: "PENDING" },
                    data: {
                        // The time starts again too, or they could reach the
                        // payment page with a minute left.
                        reservedUntil: renewed,
                        fullName,
                        phone: String(phone),
                        addressLine1,
                        addressLine2: addressLine2 || null,
                        city,
                        state,
                        pincode: String(pincode)
                    },
                });

                return res.json({ order: updatedOrder });
            }
        }

        if (cartItems.length === 0) {
            return res.status(400).json({ error: "Your cart is empty" });
        }

        if (itemCount(cartItems) > MAX_PER_ORDER) {
            return res.status(400).json({ error: `One order can have up to ${MAX_PER_ORDER} pieces. For more, please contact us and we'll help.` });
        }

        if (await heldTooLong(userId)) {
            return res.status(429).json({ error: "You've started several orders today without paying. Please try again tomorrow, or contact us and we'll help." });
        }

        const offer = bestOffer(offerLines(cartItems), await activeOffers());
        const discount = offer?.discount ?? 0;

        const order = await prisma.$transaction(async (tx) => {
            // One checkout at a time for each customer: a second at the same
            // moment waits here, then finds the first one's order.
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`checkout:${userId}`}))`;
            const already = await tx.order.findFirst({ where: { userId, status: "PENDING", reservedUntil: { gt: new Date() } }, select: { id: true } });
            if (already) throw new Error("ALREADY_STARTED");

            const orderItems: { variantId: string; quantity: number; price: number }[] = [];
            let subtotal = 0;

            for (const item of cartItems) {
                // Switched off after it went into the cart.
                if (!item.variant.product.isActive) {
                    throw new Error(`UNAVAILABLE:${item.variant.product.name}`);
                }

                const reserved = await tx.variant.updateMany({
                    where: { id: item.variantId, stockQuantity: { gte: item.quantity } },
                    data: { stockQuantity: { decrement: item.quantity } }
                });

                if (reserved.count === 0) {
                    throw new Error(`OUT_OF_STOCK:${item.variant.product.name} (${item.variant.size})`);
                }

                const price = item.variant.priceOverride ?? item.variant.product.basePrice;
                subtotal += price * item.quantity;

                orderItems.push({ variantId: item.variantId, quantity: item.quantity, price });
            }

            const shipping = shippingCost(itemCount(cartItems), String(pincode));

            return tx.order.create({
                data: {
                    userId,
                    subtotal,
                    discount,
                    offerName: offer?.code ?? null,
                    shippingCost: shipping,
                    totalAmount: subtotal - discount + shipping,
                    fullName,
                    phone: String(phone),
                    addressLine1,
                    addressLine2: addressLine2 || null,
                    city,
                    state,
                    pincode: String(pincode),
                    reservedUntil: holdUntil(),
                    items: { create: orderItems }
                }
            });
        });

        res.json({ order });

    } catch (err) {
        if (err instanceof Error && err.message === "ALREADY_STARTED") {
            return res.status(409).json({ error: "Your order is already being prepared. Please tap Continue once more." });
        }
        if (err instanceof Error && err.message.startsWith("OUT_OF_STOCK:")) {
            return res.status(409).json({
                error: `Sorry, ${err.message.replace("OUT_OF_STOCK:", "")} just went out of stock`
            });
        }
        if (err instanceof Error && err.message.startsWith("UNAVAILABLE:")) {
            return res.status(409).json({
                error: `Sorry, ${err.message.replace("UNAVAILABLE:", "")} is no longer available. Please remove it from your cart.`
            });
        }
        sendFailure(res, err);
    }
});

app.post("/orders/:id/payment", requireAuth, paymentLimit, async (req, res) => {
    const userId = (req as any).user.userId;
    const id = req.params.id;

    if (!id || Array.isArray(id)) return res.status(400).json({ error: "Invalid id" });

    try {
        const order = await prisma.order.findUnique({
            where: { id },
            include: { payment: true }
        });

        if (!order || order.userId !== userId) {
            return res.status(404).json({ error: "Order not found" });
        }

        if (order.status !== "PENDING") {
            return res.status(400).json({ error: "This order is no longer awaiting payment", startAgain: true });
        }

        if (order.reservedUntil < new Date()) {
            return res.status(400).json({ error: "Your reservation expired. Please checkout again", startAgain: true });
        }

        let { reservedUntil } = order;
        if (reservedUntil.getTime() - Date.now() < TIME_TO_PAY_MS) {
            // Only while the hold is still good: once it has run out, the stock
            // may already be going back on sale.
            const renewed = holdUntil(order.createdAt);
            // Held as long as one order can be: a new checkout, rather than
            // seconds to pay in.
            if (renewed.getTime() - Date.now() < TIME_TO_PAY_MS) {
                return res.status(400).json({ error: "Your reservation expired. Please checkout again", startAgain: true });
            }
            const { count } = await prisma.order.updateMany({
                where: { id, status: "PENDING", reservedUntil: { gt: new Date() } },
                data: { reservedUntil: renewed }
            });
            if (count === 0) {
                return res.status(400).json({ error: "Your reservation expired. Please checkout again", startAgain: true });
            }
            reservedUntil = renewed;
        }

        // Worked out here rather than in the browser, because a customer's
        // phone clock can be minutes off and would close the window too early.
        const expiresInSeconds = Math.floor((reservedUntil.getTime() - Date.now()) / 1000);

        // Re-opening the payment sheet must not create a second Razorpay order
        // against the same purchase.
        if (order.payment) {
            return res.json({
                keyId: process.env.RAZORPAY_KEY_ID,
                razorpayOrderId: order.payment.razorpayOrderId,
                amount: order.payment.amount,
                orderId: order.id,
                expiresInSeconds
            });
        }

        const amount = toPaise(order.totalAmount);

        const razorpayOrder = await getRazorpay().orders.create({
            amount,
            currency: "INR",
            receipt: order.id,
            // Take the money immediately. Left to the default, a payment can sit
            // "authorized" and never fire the payment.captured webhook.
            payment_capture: true,
            notes: { orderId: order.id }
        });

        // Pay tapped twice at once: both got this far, and the first one saved
        // is the one to pay.
        await prisma.payment.createMany({
            data: [{ orderId: order.id, razorpayOrderId: razorpayOrder.id, amount }],
            skipDuplicates: true
        });
        const payment = await prisma.payment.findUniqueOrThrow({ where: { orderId: order.id } });

        res.json({
            keyId: process.env.RAZORPAY_KEY_ID,
            razorpayOrderId: payment.razorpayOrderId,
            amount: payment.amount,
            orderId: order.id,
            expiresInSeconds
        });

    } catch (err) {
        if (err instanceof Error && err.message === "RAZORPAY_KEYS_MISSING") {
            return res.status(500).json({ error: "Payments are not configured yet" });
        }
        sendFailure(res, err);
    }
});

// Called by the browser right after Razorpay's window reports success. The
// browser's word is never taken for it: if the webhook has not confirmed the
// payment yet, the backend asks Razorpay itself.
app.post("/orders/:id/confirm-payment", requireAuth, paymentLimit, async (req, res) => {
    const userId = (req as any).user.userId;
    const id = req.params.id;

    if (!id || Array.isArray(id)) return res.status(400).json({ error: "Invalid id" });

    try {
        const order = await prisma.order.findUnique({
            where: { id },
            include: { payment: true }
        });

        if (!order || order.userId !== userId) {
            return res.status(404).json({ error: "Order not found" });
        }

        if (order.payment && order.payment.status !== "PAID") {
            await reconcilePayment(order.payment);
        }

        const latest = await prisma.order.findUniqueOrThrow({
            where: { id },
            include: { payment: true }
        });

        res.json({
            status: latest.status,
            paymentStatus: latest.payment?.status ?? null
        });

    } catch (err) {
        sendFailure(res, err);
    }
});

// A customer's order history. Orders that were paid, and any whose payment is
// under way: someone who has just paid must find it here before the bank
// confirms it. Abandoned checkouts that expired unpaid are not orders the
// customer thinks they placed.
app.get("/orders", requireAuth, async (req, res) => {
    const userId = (req as any).user.userId;

    try {
        const orders = await prisma.order.findMany({
            where: { userId, OR: [{ payment: { status: "PAID" } }, { status: "PENDING", payment: { isNot: null } }] },
            include: orderViewInclude,
            orderBy: { createdAt: "desc" }
        });

        res.json({ orders: orders.map(toOrderView) });

    } catch (err) {
        sendFailure(res, err);
    }
});

app.get("/orders/:id", requireAuth, async (req, res) => {
    const userId = (req as any).user.userId;
    const id = req.params.id;

    if (!id || Array.isArray(id)) return res.status(400).json({ error: "Invalid id" });

    try {
        const order = await prisma.order.findUnique({ where: { id }, include: orderViewInclude });

        // Someone else's order answers exactly like a missing one, so order
        // ids can't be probed to find out which exist.
        if (!order || order.userId !== userId) {
            return res.status(404).json({ error: "Order not found" });
        }

        res.json({ order: toOrderView(order) });

    } catch (err) {
        sendFailure(res, err);
    }
});

const ADMIN_ORDER_LIMIT = 200;

// Paid orders, newest first, including cancelled-but-paid ones that need a
// refund. The admin page filters this list itself. Past the newest 200, it
// also gets every order still waiting for something and the last month's (for
// its sales figures), so a busy month can't push an open order off the page.
app.get("/admin/orders", requireAuth, requireAdmin, async (req, res) => {
    try {
        const orders = await prisma.order.findMany({
            where: { payment: { status: "PAID" } },
            include: adminOrderViewInclude,
            orderBy: { createdAt: "desc" },
            take: ADMIN_ORDER_LIMIT
        });

        if (orders.length === ADMIN_ORDER_LIMIT) {
            orders.push(...await prisma.order.findMany({
                where: {
                    payment: { status: "PAID" },
                    id: { notIn: orders.map((order) => order.id) },
                    OR: [
                        { status: { in: ["PAID", "PACKED", "SHIPPED", "CANCELLATION_REQUESTED", "RETURN_REQUESTED"] } },
                        { status: { in: ["CANCELLED", "RETURNED"] }, refundedAt: null, replacementSentAt: null },
                        { createdAt: { gte: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) } }
                    ]
                },
                include: adminOrderViewInclude,
                orderBy: { createdAt: "desc" }
            }));
        }

        // Whether packing an order books it with Shiprocket.
        res.json({ orders: orders.map(toAdminOrderView), shiprocket: shiprocketEnabled() });

    } catch (err) {
        sendFailure(res, err);
    }
});

app.get("/admin/orders.csv", requireAuth, requireAdmin, async (req, res) => {
    const csv = await ordersCsv();
    await audit((req as any).user.userId, "orders.export", "Order", "all");
    res.set("Cache-Control", "no-store").type("text/csv").send(csv);
});

const TRACKING_FIELD_MAX = 100;

// Moves an order one step along PAID -> PACKED -> SHIPPED -> DELIVERED.
app.patch("/admin/orders/:id/status", requireAuth, requireAdmin, async (req, res) => {
    const id = req.params.id;
    const body = readBody(orderStatusBody, req, res);
    if (!body) return;
    const { status } = body;

    if (!id || Array.isArray(id)) return res.status(400).json({ error: "Invalid id" });

    const from = statusBefore(status);

    if (!from) {
        return res.status(400).json({ error: "An order can't be moved to that status by hand" });
    }

    let tracking = {};

    if (status === "SHIPPED") {
        const courierName = (body.courierName ?? "").trim();
        const trackingNumber = (body.trackingNumber ?? "").trim();
        const trackingUrlInput = (body.trackingUrl ?? "").trim();

        if (!courierName || !trackingNumber) {
            return res.status(400).json({ error: "Enter the courier name and tracking number" });
        }

        if (courierName.length > TRACKING_FIELD_MAX || trackingNumber.length > TRACKING_FIELD_MAX) {
            return res.status(400).json({ error: "Courier name and tracking number must be under 100 characters" });
        }

        let trackingUrl: string | null = null;

        if (trackingUrlInput) {
            // The link goes into the customer's email and order page. Only a
            // real web address is allowed: "javascript:..." would run code
            // when clicked.
            let parsed: URL | null = null;
            try { parsed = new URL(trackingUrlInput); } catch { }

            if (!parsed || (parsed.protocol !== "https:" && parsed.protocol !== "http:")) {
                return res.status(400).json({ error: "The tracking link must be a web address starting with https://" });
            }

            trackingUrl = parsed.toString();
        }

        tracking = { courierName, trackingNumber, trackingUrl, shippedAt: new Date() };
    }

    try {
        const moved = await prisma.$transaction(async (tx) => {
            // Conditional on the current status, so a double-click, or two tabs
            // open on the same order, moves it one step and not two.
            const result = await tx.order.updateMany({
                where: { id, status: from },
                data: {
                    status,
                    ...tracking,
                    ...(status === "DELIVERED" && { deliveredAt: new Date() })
                }
            });

            if (result.count === 0) return false;

            if (status === "PACKED") {
                await queueBooking(tx, id);
            }

            if (status === "SHIPPED") {
                await tx.orderEmail.createMany({
                    data: [{ orderId: id, kind: "ORDER_SHIPPED" }],
                    skipDuplicates: true
                });
                // Shipped another way while a Shiprocket booking was unfinished.
                await stopBooking(tx, id, "shipped-by-hand");
            }

            if (status === "DELIVERED") {
                await tx.orderEmail.createMany({
                    data: [{ orderId: id, kind: "ORDER_DELIVERED" }],
                    skipDuplicates: true
                });
            }

            return true;
        });

        if (!moved) {
            const current = await prisma.order.findUnique({ where: { id }, select: { status: true } });

            if (!current) return res.status(404).json({ error: "Order not found" });

            return res.status(409).json({
                error: `This order is ${describeStatus(current.status)} now, so nothing was changed.`
            });
        }

        // Through JSON so the shipped-at date is stored as text.
        await audit((req as any).user.userId, "order.status", "Order", id, JSON.parse(JSON.stringify({ from, to: status, ...tracking })));

        if (status === "SHIPPED" || status === "DELIVERED") {
            sendQueuedOrderEmails().catch((err) => reportError(err, "Sending order emails failed"));
        }
        processShipmentsSoon();

        const order = await prisma.order.findUniqueOrThrow({ where: { id }, include: adminOrderViewInclude });

        res.json({ order: toAdminOrderView(order) });

    } catch (err) {
        sendFailure(res, err);
    }
});

// Runs one cancellation / return / refund change and answers with the order
// as it now stands, or with the reason it couldn't be done.
// For the admin's changes, `admin` names the change for the audit log.
async function orderRequestRoute(
    req: express.Request,
    res: express.Response,
    change: (id: string) => Promise<void>,
    admin: false | { action: string; details?: Record<string, string | number | null> }
) {
    const id = req.params.id;

    if (!id || Array.isArray(id)) return res.status(400).json({ error: "Invalid id" });

    try {
        await change(id);

        if (admin) {
            await audit((req as any).user.userId, admin.action, "Order", id, admin.details ?? {});
            const order = await prisma.order.findUniqueOrThrow({ where: { id }, include: adminOrderViewInclude });
            return res.json({ order: toAdminOrderView(order) });
        }

        const order = await prisma.order.findUniqueOrThrow({ where: { id }, include: orderViewInclude });
        res.json({ order: toOrderView(order) });

    } catch (err) {
        if (err instanceof OrderRequestError) {
            return res.status(err.httpStatus).json({ error: err.message });
        }
        sendFailure(res, err);
    }
}

app.post("/orders/:id/cancel", requireAuth, orderRequestLimit, (req, res) => {
    const body = readBody(cancelRequestBody, req, res);
    if (!body) return;
    return orderRequestRoute(req, res, (id) => requestCancellation(id, (req as any).user.userId, body.reason), false);
});

app.post("/orders/:id/return", requireAuth, orderRequestLimit, (req, res) => {
    const body = readBody(returnRequestBody, req, res);
    if (!body) return;
    return orderRequestRoute(req, res, (id) => requestReturn(id, (req as any).user.userId, body.reason, body.details), false);
});

app.post("/admin/orders/:id/cancel", requireAuth, requireAdmin, (req, res) =>
    orderRequestRoute(req, res, (id) => cancelOrder(id), { action: "order.cancel" }));

app.post("/admin/orders/:id/decline", requireAuth, requireAdmin, (req, res) => {
    const body = readBody(declineBody, req, res);
    if (!body) return;
    return orderRequestRoute(req, res, (id) => declineRequest(id, body.note), { action: "order.decline", details: { note: body.note } });
});

app.post("/admin/orders/:id/returned", requireAuth, requireAdmin, (req, res) =>
    orderRequestRoute(req, res, (id) => markReturned(id), { action: "order.returned" }));

app.post("/admin/orders/:id/replaced", requireAuth, requireAdmin, (req, res) =>
    orderRequestRoute(req, res, (id) => markReplaced(id), { action: "order.replaced" }));

app.post("/admin/orders/:id/refund", requireAuth, requireAdmin, (req, res) => {
    const body = readBody(refundBody, req, res);
    if (!body) return;
    return orderRequestRoute(req, res, (id) => markRefunded(id, body.amount, body.reference),
        { action: "order.refund", details: { amount: body.amount, reference: body.reference ?? null } });
});

// Book a packed order with Shiprocket, or try again after a failure or a
// cancellation in the Shiprocket panel.
app.post("/admin/orders/:id/shipment", requireAuth, requireAdmin, async (req, res) => {
    const id = req.params.id;

    if (!id || Array.isArray(id)) return res.status(400).json({ error: "Invalid id" });

    try {
        await retryShipment(id);
        await audit((req as any).user.userId, "order.shipment.book", "Order", id);

        const order = await prisma.order.findUniqueOrThrow({ where: { id }, include: adminOrderViewInclude });
        res.json({ order: toAdminOrderView(order) });

    } catch (err) {
        if (err instanceof ShipmentActionError) {
            return res.status(err.httpStatus).json({ error: err.message });
        }
        sendFailure(res, err);
    }
});

// Compares two secrets in constant time, whatever their lengths.
function sameSecret(given: string, expected: string) {
    const a = crypto.createHash("sha256").update(given).digest();
    const b = crypto.createHash("sha256").update(expected).digest();
    return crypto.timingSafeEqual(a, b);
}

// Tracking updates from Shiprocket (Settings > API > Webhooks), sent with the
// token set there in the x-api-key header. The path avoids the words
// Shiprocket refuses in a webhook address ("shiprocket", "sr", "kr").
app.post("/webhooks/courier", async (req, res) => {
    const expected = process.env.SHIPROCKET_WEBHOOK_TOKEN;

    if (!expected) {
        console.log("SHIPROCKET_WEBHOOK_TOKEN is not set");
        return res.status(503).json({ error: "Webhook not configured" });
    }

    const given = req.headers["x-api-key"];

    if (typeof given !== "string" || !sameSecret(given, expected)) {
        console.warn("Courier webhook refused: wrong or missing token");
        return res.status(401).json({ error: "Invalid token" });
    }

    // Shiprocket's test message when the webhook is saved, and any update we
    // can't read, get a 200 so Shiprocket doesn't keep resending them.
    const parsed = courierWebhookBody.safeParse(req.body);
    const status = parsed.success ? (parsed.data.current_status ?? parsed.data.shipment_status) : undefined;

    if (!parsed.success || !status) {
        console.log("Courier webhook received, nothing to record (a test, or an update we can't read)");
        return res.json({ received: true });
    }

    try {
        const result = await applyCourierUpdate({
            awb: parsed.data.awb,
            status,
            at: parseShiprocketTime(parsed.data.current_timestamp),
            isReturn: [1, true, "1", "true"].includes(parsed.data.is_return as never),
        });

        // "unknown" is an AWB that isn't ours, such as Shiprocket's test.
        console.log(`Courier webhook for AWB ${parsed.data.awb}: ${status} (${result})`);
        res.json({ received: true, result });

    } catch (err) {
        // A 500 makes Shiprocket try again later, which is what we want if
        // our own database was briefly unavailable.
        sendFailure(res, err);
    }
});

app.post("/webhooks/razorpay", async (req, res) => {
    const signature = req.headers["x-razorpay-signature"];
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const rawBody = (req as any).rawBody as Buffer | undefined;

    if (!secret) {
        console.log("RAZORPAY_WEBHOOK_SECRET is not set");
        return res.status(500).json({ error: "Webhook not configured" });
    }

    if (typeof signature !== "string" || !rawBody) {
        return res.status(400).json({ error: "Missing signature" });
    }

    const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    const expectedBuffer = Buffer.from(expected, "utf8");
    const signatureBuffer = Buffer.from(signature, "utf8");

    // Compared byte-by-byte in constant time. A normal === leaks how much of
    // the signature was correct through how long the comparison took, which is
    // enough to forge one guess at a time.
    if (
        expectedBuffer.length !== signatureBuffer.length ||
        !crypto.timingSafeEqual(expectedBuffer, signatureBuffer)
    ) {
        return res.status(400).json({ error: "Invalid signature" });
    }

    // Signed by Razorpay, but still checked for shape: a payload we can't read
    // is logged and acknowledged rather than crashing on a missing field.
    const parsed = razorpayWebhookBody.safeParse(req.body);
    if (!parsed.success) {
        console.log("Webhook payload in an unexpected shape", JSON.stringify(req.body).slice(0, 500));
        return res.json({ received: true });
    }

    const event = parsed.data.event;
    const entity = parsed.data.payload?.payment?.entity;

    // Anything we do not handle is still a success as far as Razorpay is
    // concerned. Answering with an error would make it retry forever.
    if ((event !== "payment.captured" && event !== "payment.failed") || !entity) {
        return res.json({ received: true });
    }

    try {
        const payment = await prisma.payment.findUnique({
            where: { razorpayOrderId: entity.order_id }
        });

        if (!payment) {
            console.log("Webhook for unknown razorpay order", entity.order_id);
            return res.json({ received: true });
        }

        if (event === "payment.failed") {
            // Deliberately does not cancel the order. The reservation expires
            // on its own, and until it does the customer can retry and get the
            // same order back.
            await prisma.payment.updateMany({
                where: { id: payment.id, status: { not: "PAID" } },
                data: { status: "FAILED", rawWebhookPayload: req.body }
            });

            return res.json({ received: true });
        }

        if (entity.amount !== payment.amount) {
            reportProblem(`Amount mismatch on payment ${payment.id}: paid ${entity.amount}, expected ${payment.amount}`, ["amount-mismatch", payment.id]);
            return res.json({ received: true });
        }

        // A duplicate delivery comes back "already-paid" and changes nothing.
        await markOrderPaid(payment.id, entity.id, req.body);

        res.json({ received: true });

    } catch (err) {
        // A 500 tells Razorpay to retry, which is what we want if our own
        // database was briefly unavailable.
        sendFailure(res, err);
    }
});

// Whether req.ip, which the limits count by, is the visitor's own address or
// one of the hosting's. Said once for each kind of route a request takes, and
// without any address, so a change at the hosting shows in the logs.
const routesNoted = new Set<string>();
function noteRoute(req: express.Request) {
    const visitor = req.get("cf-connecting-ip");
    if (!visitor || routesNoted.size >= 10) return;
    const hops = (req.get("x-forwarded-for") ?? "").split(",").map((hop) => hop.trim());
    const route = `${hops.length} forwarded hop(s), visitor is number ${hops.lastIndexOf(visitor) + 1}, req.ip is the visitor: ${req.ip === visitor}`;
    if (routesNoted.has(route)) return;
    routesNoted.add(route);
    console.log(`Visitor address check: ${route}`);
}

app.get("/health", (req, res) => {
    noteRoute(req);
    res.json({
        status: "ok"
    })
})

// Served on the shop's own domain through a Vercel rewrite (frontend/vercel.json),
// built here because only the backend knows which products are for sale.
// robots.txt is a fixed file in frontend/public instead: Render answers it with
// "Disallow: /" while this server sleeps.
app.get("/sitemap.xml", async (req, res) => {
    res.type("application/xml").send(await cached("sitemap", sitemapXml));
})

// Anything no route above matched.
app.use((req, res) => {
    res.status(404).json({ error: "Not found" });
});

// The one place errors end up: anything a route didn't catch itself, and
// Express 5 sends every rejected async handler here too. The details go to
// the logs; the visitor only ever sees a plain message, never a stack trace.
app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    const type = (err as { type?: string })?.type;

    if (type === "entity.parse.failed") {
        return res.status(400).json({ error: "The request body isn't valid JSON" });
    }
    if (type === "entity.too.large") {
        return res.status(413).json({ error: "The request is too large" });
    }

    const what = `${req.method} ${req.path} failed`;
    if (res.headersSent) {
        reportError(err, what);
        return next(err);
    }
    sendFailure(res, err, what);
});

process.on("unhandledRejection", (reason) => {
    reportError(reason, "Unhandled promise rejection");
});


startJobs();

const server = app.listen(process.env.PORT || 4000, () => {
    console.log(`Server Running On Port ${process.env.PORT || 4000}`);
    checkShiprocketLogin();
});

// Render stops the old server on every deploy. Finish what customers are in
// the middle of (it allows 30 seconds) before going.
process.once("SIGTERM", () => {
    console.log("Stopping: finishing open requests");
    setTimeout(() => process.exit(0), 25_000).unref();
    server.close(() => prisma.$disconnect().finally(() => process.exit(0)));
    server.closeIdleConnections();
});
