import { useState, useEffect, useRef } from "react"
import type { ReactNode } from "react"
import { Link, Navigate, useSearchParams } from "react-router-dom"
import { getToken, authFetch, authDownload, failureMessage } from "../lib/api"
import { formatPrice } from "../lib/format"
import { sized } from "../lib/images"
import { statusLabel, formatDate, formatDateTime, courierProblem, toneFor } from "../lib/orders"
import type { AdminOrderView, OrderStatus } from "../lib/orders"
import AdminPage from "../components/AdminPage"

// Tabs across the top, each a filter over the same list.
const VIEWS: { key: string; label: string; matches: (order: AdminOrderView) => boolean }[] = [
    { key: "requests", label: "Requests", matches: (o) => o.status === "CANCELLATION_REQUESTED" || o.status === "RETURN_REQUESTED" },
    { key: "to-pack", label: "To pack", matches: (o) => o.status === "PAID" },
    { key: "to-ship", label: "To ship", matches: (o) => o.status === "PACKED" },
    { key: "shipped", label: "Shipped", matches: (o) => o.status === "SHIPPED" },
    { key: "delivered", label: "Delivered", matches: (o) => o.status === "DELIVERED" },
    { key: "refund", label: "Refund needed", matches: (o) => o.refundNeeded },
    { key: "closed", label: "Cancelled & returned", matches: (o) => (o.status === "CANCELLED" || o.status === "RETURNED") && !o.refundNeeded },
    { key: "all", label: "All", matches: () => true },
];

// Where an order lands after each step, for the notice shown once it has
// moved out of the tab the admin is looking at.
const DONE_NOTICE: Partial<Record<OrderStatus, string>> = {
    PACKED: "marked packed. It's now under To ship.",
    SHIPPED: "marked shipped, and the customer is being emailed. It's now under Shipped.",
    DELIVERED: "marked delivered. It's now under Delivered.",
};

const DAY_MS = 24 * 60 * 60 * 1000;

// Tabs with work to do show whoever has waited longest first; the rest, and
// All, are newest first, as they come.
const OLDEST_FIRST = ["requests", "to-pack", "to-ship", "refund"];
const placed = (order: AdminOrderView) => Date.parse(order.paidAt ?? order.createdAt);

// The customer reads "refund in progress"; here it's still to be done.
const adminLabel = (order: AdminOrderView) => (order.refundNeeded ? `${order.status === "RETURNED" ? "Returned" : "Cancelled"}, refund needed` : statusLabel(order));

// Customers are told we dispatch within 1-2 working days. Null until it's
// been two days.
function waiting(order: AdminOrderView) {
    if (order.status !== "PAID" && order.status !== "PACKED") return null;
    const days = Math.floor((Date.now() - placed(order)) / DAY_MS);
    return days >= 2 ? `Waiting ${days} days` : null;
}

function addressText({ address: a, customerEmail }: AdminOrderView) {
    return [a.fullName, a.addressLine1, a.addressLine2, `${a.city}, ${a.state} ${a.pincode}`, `Phone: ${a.phone}`, customerEmail].filter(Boolean).join("\n");
}

const whatsApp = (order: AdminOrderView) =>
    `https://wa.me/91${order.address.phone}?text=${encodeURIComponent(`Hi ${order.address.fullName.split(" ")[0]}, this is Mellora Belle about your order #${order.number}. `)}`;

// Orders paid in the last `days` days, and what they brought in after refunds,
// the ones already sent and the ones still owed.
function sales(orders: AdminOrderView[], days: number) {
    const kept = (o: AdminOrderView) => !o.refundNeeded && (o.refundAmount ?? 0) < o.totalAmount;
    const recent = orders.filter((o) => kept(o) && o.paidAt && Date.now() - Date.parse(o.paidAt) < days * DAY_MS);
    const revenue = recent.reduce((sum, o) => sum + o.totalAmount - (o.refundAmount ?? 0), 0);
    return `${recent.length} ${recent.length === 1 ? "order" : "orders"}, ${formatPrice(revenue)}`;
}

type ShipForm = { courierName: string; trackingNumber: string; trackingUrl: string };
type RefundForm = { amount: string; reference: string };

// A booking takes a few seconds: while one is under way, the list is fetched
// again every few seconds, up to this many times.
const POLL_MS = 4000;
const MAX_POLLS = 30;

// A list older than this is fetched again when the page comes back into view.
const STALE_MS = 2 * 60 * 1000;

// Until when the customer may still cancel, or null once they can't.
function cancelWindow(order: AdminOrderView) {
    if (!order.cancelUntil || Date.parse(order.cancelUntil) <= Date.now()) return null;
    return new Date(order.cancelUntil).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

// The All tab shows this many at first, and this many more each time.
const PAGE = 20;

// By order number ("#1023" for exactly that one), name, phone, email or tracking number.
function found(order: AdminOrderView, search: string) {
    const wanted = search.trim().toLowerCase();
    if (/^#\d+$/.test(wanted)) return wanted === `#${order.number}`;
    return !wanted || [String(order.number), order.address.fullName, order.address.phone, order.customerEmail, order.trackingNumber ?? "", order.shipment?.awb ?? ""]
        .some((text) => text.toLowerCase().includes(wanted));
}

function shipmentUnderWay(order: AdminOrderView) {
    const s = order.shipment;
    return !!s && ((s.status === "BOOKING" && s.attempts === 0 && order.status === "PACKED") || s.status === "CANCELLING");
}

// The Shiprocket booking, and what to do about it.
function ShipmentInfo({ order, shiprocket, busy, onBook }: { order: AdminOrderView; shiprocket: boolean; busy: boolean; onBook: () => void }) {
    const s = order.shipment;
    const packed = order.status === "PACKED";

    if (!s) {
        if (!shiprocket || !packed) return null;
        return <p>Not booked with Shiprocket. <button disabled={busy} onClick={onBook}>Book with Shiprocket</button></p>;
    }

    const update = s.courierStatus && (
        <p>
            Courier update: <strong>{s.courierStatus}</strong>
            {s.courierStatusAt && <> ({formatDateTime(s.courierStatusAt)})</>}
            {courierProblem(s.courierStatus) && <> · <strong>needs attention in the Shiprocket panel</strong></>}
        </p>
    );

    let message;
    switch (s.status) {
        case "BOOKING":
            message = order.status === "CANCELLATION_REQUESTED"
                ? <p>Shiprocket booking paused until you answer the cancellation request.</p>
                : s.attempts === 0
                    ? <p>Booking with Shiprocket…</p>
                    : <p>Shiprocket booking failed {s.attempts} {s.attempts === 1 ? "time" : "times"}, trying again automatically. Last error: {s.lastError}</p>;
            break;
        case "BOOKED":
            message = (
                <p>
                    Booked with Shiprocket: {s.courierName}, AWB {s.awb}.{" "}
                    {s.pickupScheduledFor ? `Pickup on ${formatDateTime(s.pickupScheduledFor)}.` : s.pickupRequestedAt && "Pickup requested."}{" "}
                    {s.labelUrl && <a href={s.labelUrl} target="_blank" rel="noreferrer">Print the label</a>}
                    {packed && <><br />It moves to Shipped by itself when the courier collects it.</>}
                </p>
            );
            break;
        case "FAILED":
            message = packed ? (
                <p>
                    <strong>Shiprocket booking failed:</strong> {s.lastError}<br />
                    Fix it in Shiprocket (for example, add money to the wallet), then{" "}
                    <button disabled={busy} onClick={onBook}>Try again</button>, or ship it another way and fill in the form below.
                </p>
            ) : order.status === "CANCELLED" ? (
                <p>
                    <strong>Couldn't cancel the Shiprocket booking:</strong> {s.lastError}<br />
                    <button disabled={busy} onClick={onBook}>Try again</button> or cancel it in the Shiprocket panel.
                </p>
            ) : (
                <p><strong>Shiprocket booking failed:</strong> {s.lastError}</p>
            );
            break;
        case "CANCELLING":
            message = <p>Cancelling the Shiprocket booking…</p>;
            break;
        case "CANCELLED":
            message = packed
                ? <p>The Shiprocket booking was cancelled. <button disabled={busy} onClick={onBook}>Book again</button></p>
                : <p>Shiprocket booking cancelled.</p>;
            break;
    }

    return <>{message}{update}</>;
}

function ByHand({ folded, children }: { folded: boolean; children: ReactNode }) {
    if (!folded) return <div>{children}</div>;
    return (
        <details className="my-3">
            <summary className="flex min-h-11 cursor-pointer items-center text-muted underline underline-offset-4">Collected, but still here? Mark it shipped yourself</summary>
            {children}
        </details>
    );
}

function AdminOrders() {
    const token = getToken();

    const [orders, setOrders] = useState<AdminOrderView[] | null>(null);
    // Whether marking an order packed books it with Shiprocket.
    const [shiprocket, setShiprocket] = useState(false);
    const pollsLeft = useRef(MAX_POLLS);
    const [error, setError] = useState<string | null>(null);
    // The tab is in the address, so Back returns to it. ?order=1023 is the link
    // in the shop's emails: that one order, whichever tab it's in.
    const [params, setParams] = useSearchParams();
    const only = params.get("order");
    const [firstView, setFirstView] = useState("to-pack");
    const view = VIEWS.find((v) => v.key === params.get("view"))?.key ?? firstView;
    const setView = (key: string) => {
        setNotice("");
        setProblem("");
        setLimit(PAGE);
        setParams({ view: key }, { replace: true });
    };
    const [shipForms, setShipForms] = useState<Record<string, ShipForm>>({});
    const [declineNotes, setDeclineNotes] = useState<Record<string, string>>({});
    const [refundForms, setRefundForms] = useState<Record<string, RefundForm>>({});
    // Errors stay on the order: it didn't move, so it's still on screen.
    const [errors, setErrors] = useState<Record<string, string>>({});
    // Success goes at the top: a moved order leaves the current tab at once.
    const [notice, setNotice] = useState("");
    const [problem, setProblem] = useState("");
    const [limit, setLimit] = useState(PAGE);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [search, setSearch] = useState("");
    const [copied, setCopied] = useState<string | null>(null);
    const loadedAt = useRef(0);

    useEffect(() => {
        if (!token) return;

        authFetch("/admin/orders")
            .then((data) => {
                if (!data.orders) {
                    setError(data.error ?? "Could not load orders");
                    return;
                }
                loadedAt.current = Date.now();
                setOrders(data.orders);
                setShiprocket(Boolean(data.shiprocket));
                // A customer waiting on an answer comes first.
                if (data.orders.some(VIEWS[0]!.matches)) setFirstView("requests");
            })
            .catch((err) => setError(failureMessage(err)));
    }, [token]);

    const underWay = orders?.some(shipmentUnderWay) ?? false;

    useEffect(() => {
        if (!underWay || pollsLeft.current <= 0) return;

        const timer = setTimeout(() => {
            pollsLeft.current -= 1;
            authFetch("/admin/orders")
                .then((data) => { if (data.orders) setOrders(data.orders); })
                .catch(() => { /* try again on the next tick */ });
        }, POLL_MS);

        return () => clearTimeout(timer);
    }, [underWay, orders]);

    // Coming back to a page left open on the phone: show today's orders, not
    // the ones from when it was opened.
    useEffect(() => {
        if (!token) return;
        const refresh = () => {
            if (document.visibilityState !== "visible" || !loadedAt.current || Date.now() - loadedAt.current < STALE_MS) return;
            loadedAt.current = Date.now();
            authFetch("/admin/orders")
                .then((data) => { if (data.orders) setOrders(data.orders); })
                .catch(() => { /* the list stays as it was */ });
        };
        document.addEventListener("visibilitychange", refresh);
        return () => document.removeEventListener("visibilitychange", refresh);
    }, [token]);

    if (!token) {
        return <Navigate to={`/admin/login?from=${encodeURIComponent(`/admin/orders${params.toString() ? `?${params}` : ""}`)}`} replace />;
    }

    if (error || !orders) return <AdminPage title="Orders" error={error} loading />;

    // Filled in from the Shiprocket booking when there is one.
    function shipFormFor(order: AdminOrderView): ShipForm {
        return shipForms[order.id] ?? { courierName: order.courierName ?? "", trackingNumber: order.trackingNumber ?? "", trackingUrl: order.trackingUrl ?? "" };
    }

    function updateShipForm(order: AdminOrderView, field: keyof ShipForm, value: string) {
        setShipForms((prev) => ({ ...prev, [order.id]: { ...shipFormFor(order), [field]: value } }));
    }

    function refundFormFor(order: AdminOrderView): RefundForm {
        return refundForms[order.id] ?? { amount: String(order.totalAmount), reference: "" };
    }

    function updateRefundForm(order: AdminOrderView, field: keyof RefundForm, value: string) {
        setRefundForms((prev) => ({ ...prev, [order.id]: { ...refundFormFor(order), [field]: value } }));
    }

    // Sends one change for one order, swaps in the order the server sends back,
    // and says what happened.
    async function act(order: AdminOrderView, path: string, init: RequestInit, done: string) {
        setBusyId(order.id);
        setNotice("");
        setProblem("");
        setErrors((prev) => ({ ...prev, [order.id]: "" }));

        try {
            const data = await authFetch(`/admin/orders/${order.id}/${path}`, init);

            if (data.order) {
                pollsLeft.current = MAX_POLLS;
                setOrders((prev) => prev && prev.map((o) => (o.id === order.id ? data.order : o)));
                setNotice(`Order #${order.number} ${done}`);
            } else {
                // Usually the order has moved on since this page was opened, so
                // show it as it is now. If that takes it out of this tab, the
                // reason has to be at the top.
                const error = data.error ?? "Something went wrong";
                const latest = await authFetch("/admin/orders").catch(() => null);
                const now = latest?.orders?.find((o: AdminOrderView) => o.id === order.id);
                if (latest?.orders) setOrders(latest.orders);
                if (now && now.status !== order.status) setProblem(`Order #${order.number}: ${error}`);
                else setErrors((prev) => ({ ...prev, [order.id]: error }));
            }
        } catch (err) {
            setErrors((prev) => ({ ...prev, [order.id]: failureMessage(err, "Could not reach the server. Check the order before trying again.") }));
        } finally {
            setBusyId(null);
        }
    }

    function moveTo(order: AdminOrderView, status: OrderStatus) {
        if (status === "DELIVERED" && !window.confirm(`Mark order #${order.number} as delivered? This can't be undone.`)) {
            return;
        }
        const { courierName, trackingNumber } = shipFormFor(order);
        if (status === "SHIPPED" && courierName.trim() && trackingNumber.trim()
            && !window.confirm(`Mark order #${order.number} as shipped with ${courierName.trim()}, tracking number ${trackingNumber.trim()}? The customer is emailed now.`)) {
            return;
        }
        const canCancelUntil = status === "PACKED" ? cancelWindow(order) : null;
        if (canCancelUntil && !window.confirm(`The customer can still cancel until ${canCancelUntil}.${shiprocket ? " Packing books the courier now." : ""} Pack order #${order.number} anyway?`)) {
            return;
        }
        const done = status === "PACKED" && shiprocket
            ? "marked packed and is being booked with Shiprocket. It's now under To ship."
            : DONE_NOTICE[status] ?? "updated.";
        act(order, "status", {
            method: "PATCH",
            body: JSON.stringify({ status, ...(status === "SHIPPED" && shipFormFor(order)) }),
        }, done);
    }

    function book(order: AdminOrderView) {
        act(order, "shipment", { method: "POST" }, "is being booked with Shiprocket.");
    }

    function cancel(order: AdminOrderView) {
        const booked = order.shipment?.status === "BOOKED" || order.shipment?.status === "BOOKING";
        if (!window.confirm(`Cancel order #${order.number}? Its stock goes back on sale and the customer is emailed.${booked ? " The Shiprocket booking is cancelled too." : ""} You then refund them in Razorpay.`)) {
            return;
        }
        act(order, "cancel", { method: "POST" }, "cancelled and the customer is being emailed. Refund it next: it's under Refund needed.");
    }

    function decline(order: AdminOrderView) {
        act(order, "decline", { method: "POST", body: JSON.stringify({ note: declineNotes[order.id] ?? "" }) },
            "request declined, and the customer is being emailed your note.");
    }

    function markReturned(order: AdminOrderView) {
        if (!window.confirm(`Has the parcel for order #${order.number} arrived and been checked?`)) return;
        act(order, "returned", { method: "POST" }, "marked returned. Send a replacement or refund it next: it's under Refund needed.");
    }

    function markReplaced(order: AdminOrderView) {
        if (!window.confirm(`Have you sent a replacement for order #${order.number}? It won't be refunded.`)) return;
        act(order, "replaced", { method: "POST" }, "marked as replaced, so no refund is owed.");
    }

    function markRefunded(order: AdminOrderView) {
        const form = refundFormFor(order);
        // Without an amount the server says what's missing.
        if (Number(form.amount) > 0 && !window.confirm(`Have you already refunded ₹${form.amount} in Razorpay? The customer is emailed now. This page doesn't send the money.`)) return;
        act(order, "refund", { method: "POST", body: JSON.stringify({ amount: Number(form.amount), reference: form.reference }) },
            "marked refunded, and the customer is being emailed.");
    }

    async function copyAddress(order: AdminOrderView) {
        try {
            await navigator.clipboard.writeText(addressText(order));
            setCopied(order.id);
        } catch {
            setErrors((prev) => ({ ...prev, [order.id]: "Couldn't copy it. Press and hold the address to copy it." }));
        }
    }

    async function downloadOrders() {
        setNotice("");
        try {
            await authDownload("/admin/orders.csv", `mellora-belle-orders-${new Date().toISOString().slice(0, 10)}.csv`);
        } catch {
            setNotice("The download didn't work. Please try again.");
        }
    }

    const current = VIEWS.find((v) => v.key === view) ?? VIEWS[0]!;
    const matching = only
        ? orders.filter((o) => String(o.number) === only)
        : orders.filter((o) => current.matches(o) && (view !== "all" || found(o, search)));
    if (!only && OLDEST_FIRST.includes(view)) matching.sort((a, b) => placed(a) - placed(b));
    // Finished orders pile up; work to be done is always shown in full.
    const visible = only || OLDEST_FIRST.includes(view) ? matching : matching.slice(0, limit);
    // Empty tabs only get in the way. The one being looked at stays.
    const tabs = VIEWS.map((v) => ({ ...v, count: orders.filter(v.matches).length }))
        .filter((v) => v.count > 0 || v.key === view || v.key === "to-pack" || v.key === "all");

    return (
        <AdminPage title="Orders">
            <p>
                Last 7 days: {sales(orders, 7)} · Last 30 days: {sales(orders, 30)} (after refunds).
                Visitor numbers are in Google Analytics.
            </p>

            <nav aria-label="Orders by step">
                {tabs.map((v) => (
                    <button key={v.key} onClick={() => setView(v.key)} aria-pressed={!only && v.key === view}>
                        {v.label} ({v.count})
                    </button>
                ))}
            </nav>

            {notice && <p role="status" className="rounded-box border border-olive/30 bg-olive-soft px-4 py-3 text-olive"><strong>{notice}</strong></p>}

            {problem && <p role="alert" className="rounded-box border border-rust/30 bg-rust-soft px-4 py-3 text-rust"><strong>{problem}</strong></p>}

            {!only && view === "all" && orders.length > 0 && (
                <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setLimit(PAGE); }} className="mt-2 w-full sm:w-96"
                    placeholder="Name, phone or order number" aria-label="Search orders" />
            )}

            {only && visible.length > 0 && <p className="text-sm text-muted">Showing only order #{only}. Tap a tab to see the others.</p>}

            {visible.length === 0 && (
                <p>{only ? `Order #${only} isn't in this list. Its payment may not have come through.` : view === "to-pack" ? "Nothing to pack. You're all caught up." : view === "all" && search ? "No order matches that." : "Nothing here."}</p>
            )}

            {visible.map((order) => {
                const form = shipFormFor(order);
                const refund = refundFormFor(order);
                const busy = busyId === order.id;
                const openRequest = order.status === "CANCELLATION_REQUESTED" || order.status === "RETURN_REQUESTED";

                return (
                    <section key={order.id}>
                        <h2>
                            Order #{order.number}{" "}
                            <span className={`ml-1 inline-block rounded-tag px-2 text-sm ${toneFor(order)}`}>{adminLabel(order)}</span>
                            {waiting(order) && <span className="ml-2 inline-block rounded-tag bg-rust-soft px-2 text-sm text-rust">{waiting(order)}</span>}
                        </h2>
                        <p>
                            Paid {order.paidAt ? formatDateTime(order.paidAt) : "-"} · <strong>{formatPrice(order.totalAmount)}</strong>
                            {" "}({formatPrice(order.subtotal)}{order.discount > 0 && ` − ${formatPrice(order.discount)} offer`}{order.shippingCost > 0 ? ` + ${formatPrice(order.shippingCost)} shipping` : ", free shipping"})
                            <span className="block text-xs text-muted">Razorpay payment {order.razorpayPaymentId ?? "-"}</span>
                        </p>

                        {/* The photo, the size and how many: what to take off the shelf. */}
                        <div className="my-3 space-y-2">
                            {order.items.map((item) => (
                                <div key={item.id} className="flex items-center gap-3">
                                    {item.image
                                        ? <img src={sized(item.image, 160)} alt="" loading="lazy" className="aspect-[2/3] w-12 shrink-0 bg-sand object-cover" />
                                        : <span className="aspect-[2/3] w-12 rounded-box shrink-0 bg-sand" />}
                                    <span>{item.productName}<br /><strong>Size {item.size} × {item.quantity}</strong></span>
                                </div>
                            ))}
                        </div>

                        <p>
                            <strong>{order.address.fullName}</strong><br />
                            <a href={`tel:+91${order.address.phone}`}>{order.address.phone}</a> · <a href={`mailto:${order.customerEmail}`} className="break-all">{order.customerEmail}</a><br />
                            {order.address.addressLine1}
                            {order.address.addressLine2 && `, ${order.address.addressLine2}`},{" "}
                            {order.address.city}, {order.address.state} {order.address.pincode}
                        </p>
                        <p className="flex flex-wrap gap-x-6">
                            <a href={whatsApp(order)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center">WhatsApp them</a>
                            <button className="quiet" onClick={() => copyAddress(order)}>{copied === order.id ? "Copied" : "Copy address"}</button>
                        </p>

                        {order.courierName && (
                            <p>
                                {order.courierName} · {order.trackingNumber}
                                {order.trackingUrl && <> · <a href={order.trackingUrl} target="_blank" rel="noreferrer">track</a></>}
                            </p>
                        )}

                        <ShipmentInfo order={order} shiprocket={shiprocket} busy={busy} onBook={() => book(order)} />

                        {openRequest && (
                            <div>
                                <p>
                                    <strong>{order.status === "CANCELLATION_REQUESTED" ? "Wants to cancel" : "Wants to return"}:</strong>{" "}
                                    {order.requestReason ?? "no reason given"}
                                </p>
                                {order.status === "CANCELLATION_REQUESTED" ? (
                                    <button disabled={busy} onClick={() => cancel(order)}>Approve: cancel the order</button>
                                ) : (
                                    <p>
                                        Ask for photos or an unboxing video if they haven't sent them. Arrange the
                                        return with the customer: we pay its shipping. Once the parcel is back and checked:{" "}
                                        <button disabled={busy} onClick={() => markReturned(order)}>Mark as returned</button>
                                    </p>
                                )}
                                <p>
                                    <input placeholder="Why not? (emailed to the customer)" aria-label="Why not? (emailed to the customer)" className="w-full sm:w-96" value={declineNotes[order.id] ?? ""} maxLength={500}
                                        onChange={(e) => setDeclineNotes((prev) => ({ ...prev, [order.id]: e.target.value }))} />
                                    <button disabled={busy} onClick={() => decline(order)}>Decline</button>
                                </p>
                            </div>
                        )}

                        {order.status === "PAID" && (
                            <>
                                {cancelWindow(order) && <p>The customer can cancel until {cancelWindow(order)}, so it's best to pack after that.</p>}
                                {shiprocket && <p>Packing it books the courier with Shiprocket.</p>}
                                <button className={cancelWindow(order) ? "" : "main"} disabled={busy} onClick={() => moveTo(order, "PACKED")}>Mark as packed</button>
                            </>
                        )}

                        {/* A booked parcel moves to Shipped by itself, so this is out of the way. */}
                        {order.status === "PACKED" && (
                            <ByHand folded={order.shipment?.status === "BOOKED"}>
                                <input placeholder="Courier (e.g. Delhivery)" aria-label="Courier" value={form.courierName}
                                    onChange={(e) => updateShipForm(order, "courierName", e.target.value)} />
                                <input placeholder="Tracking number" aria-label="Tracking number" value={form.trackingNumber}
                                    onChange={(e) => updateShipForm(order, "trackingNumber", e.target.value)} />
                                <input placeholder="Tracking link (optional)" aria-label="Tracking link (optional)" type="url" value={form.trackingUrl}
                                    onChange={(e) => updateShipForm(order, "trackingUrl", e.target.value)} />
                                <button disabled={busy} onClick={() => moveTo(order, "SHIPPED")}>
                                    Mark as shipped and email the customer
                                </button>
                            </ByHand>
                        )}

                        {(order.status === "PAID" || order.status === "PACKED") && (
                            <p><button className="quiet" disabled={busy} onClick={() => cancel(order)}>Cancel order</button></p>
                        )}

                        {order.status === "SHIPPED" && (
                            <button className="main" disabled={busy} onClick={() => moveTo(order, "DELIVERED")}>Mark as delivered</button>
                        )}

                        {order.status === "RETURNED" && (
                            <p>If the returned item can be sold again, add it back on the <Link to="/admin">Stock</Link> page.</p>
                        )}

                        {order.refundNeeded && (
                            <div>
                                <p>
                                    <strong>Refund needed.</strong> In the <a href="https://dashboard.razorpay.com/" target="_blank" rel="noreferrer">Razorpay
                                    dashboard</a>, open Payments, find payment <span className="break-all">{order.razorpayPaymentId}</span> and
                                    click Refund. Then record it here:
                                </p>
                                <p>
                                    <label className="block">
                                        Amount refunded (₹)<br />
                                        <input type="number" inputMode="numeric" min={1} max={order.totalAmount} value={refund.amount}
                                            onChange={(e) => updateRefundForm(order, "amount", e.target.value)} />
                                    </label>
                                    <input placeholder="Razorpay refund ID (optional)" aria-label="Razorpay refund ID (optional)" className="w-full sm:w-80" value={refund.reference} maxLength={100}
                                        onChange={(e) => updateRefundForm(order, "reference", e.target.value)} />
                                    <button className="main" disabled={busy} onClick={() => markRefunded(order)}>Mark as refunded and email the customer</button>
                                </p>
                                {order.status === "RETURNED" && (
                                    <p>
                                        Or, if you sent a replacement instead (take it off on the <Link to="/admin">Stock</Link> page):{" "}
                                        <button disabled={busy} onClick={() => markReplaced(order)}>Mark as replaced (no refund)</button>
                                    </p>
                                )}
                            </div>
                        )}

                        {order.replacementSentAt && <p>Replacement sent on {formatDate(order.replacementSentAt)}</p>}

                        {order.refundedAt && (
                            <p>
                                Refunded {formatPrice(order.refundAmount ?? 0)} on {formatDate(order.refundedAt)}
                                {order.refundReference && <> · {order.refundReference}</>}
                            </p>
                        )}

                        {errors[order.id] && <p role="alert" className="text-rust"><strong>{errors[order.id]}</strong></p>}
                    </section>
                );
            })}

            {visible.length < matching.length && (
                <p><button onClick={() => setLimit((n) => n + PAGE)}>Show more ({matching.length - visible.length} left)</button></p>
            )}

            <p className="mt-8">
                <button onClick={downloadOrders}>Download all orders (Excel)</button><br />
                <span className="text-xs text-muted">It has customers' addresses, so keep it private.</span>
            </p>
        </AdminPage>
    );
}

export default AdminOrders
