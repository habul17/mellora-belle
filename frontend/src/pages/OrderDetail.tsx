import { useState, useEffect } from "react"
import type { ReactNode } from "react"
import { Link, Navigate, useParams } from "react-router-dom"
import { getToken, authFetch, DOWN_MESSAGE, failureMessage } from "../lib/api"
import { ORDER_STEPS, RETURN_REASONS, formatDate, formatDateTime, neverPaid, soldOutBeforePayment } from "../lib/orders"
import type { OrderView } from "../lib/orders"
import { business, returns, shipping } from "../lib/business"
import { announceCartChange } from "../lib/cartCount"
import { formatPrice } from "../lib/format"
import { sized } from "../lib/images"
import { usePageTitle } from "../lib/usePageTitle"
import { capsLinkClass, inputClass, linkClass, pageTitleClass, selectClass } from "../lib/styles"
import { Button, ButtonLink, Container, EmptyState, ErrorState, Field, Notice, PageLoading } from "../components/ui"
import { CheckIcon } from "../components/icons"
import StatusBadge from "../components/StatusBadge"

function OrderDetail() {
    const token = getToken();
    const { id } = useParams();

    const [order, setOrder] = useState<OrderView | null>(null);
    const [error, setError] = useState<string | null>(null);
    usePageTitle(order ? `Order #${order.number}` : "Your order");

    useEffect(() => {
        if (!token || !id) return;

        authFetch(`/orders/${id}`)
            .then((data) => {
                if (data.order) setOrder(data.order);
                else setError(data.error === "Order not found" ? "We couldn't find that order." : data.error ?? "Could not load this order");
            })
            .catch((err) => setError(failureMessage(err)));
    }, [token, id]);

    if (!token) {
        return <Navigate to={`/login?from=/orders/${id}`} replace />;
    }

    if (error === DOWN_MESSAGE) return <ErrorState message={error} />;
    if (error) {
        return (
            <EmptyState title="Something went wrong" action={<ButtonLink to="/orders">See all your orders</ButtonLink>}>
                <p>{error}</p>
            </EmptyState>
        );
    }
    if (!order) return <PageLoading />;

    // A return request or a return happens after delivery, so every step was reached.
    const stepStatus = order.status === "RETURN_REQUESTED" || order.status === "RETURNED" ? "DELIVERED" : order.status;
    const reachedIndex = ORDER_STEPS.findIndex((step) => step.status === stepStatus);
    const shipped = order.shippedAt !== null;

    return (
        <>
            <Container width="order" className="pt-2 sm:pt-6">
                <p className="mb-2 sm:mb-3">
                    <Link to="/orders" className={`text-muted ${capsLinkClass}`}>← All orders</Link>
                </p>

                <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-stone pb-6">
                    <div>
                        <h1 className={pageTitleClass}>Order #{order.number}</h1>
                        <p className="mt-2 text-sm text-muted">{order.status === "PENDING" || neverPaid(order) ? "Started" : "Placed"} on {formatDate(order.paidAt ?? order.createdAt)}</p>
                    </div>
                    <StatusBadge order={order} />
                </header>

                <div className="space-y-6">
                    {order.status === "PENDING" ? <PendingPayment order={order} onChange={setOrder} /> : <OrderOutcome order={order} />}

                    {reachedIndex >= 0 && (
                        <ol className="grid grid-cols-4 gap-2" aria-label="Order progress">
                            {ORDER_STEPS.map((step, index) => {
                                const done = index <= reachedIndex;
                                return (
                                    <li key={step.status} className="flex flex-col gap-2">
                                        <span className={`h-1 ${done ? "bg-plum" : "bg-stone"}`} />
                                        <span className={`flex items-center gap-1 text-[11px] tracking-[0.08em] uppercase sm:text-xs sm:tracking-[0.14em] ${done ? "text-ink" : "text-muted"}`}>
                                            {done && <CheckIcon width={14} height={14} className="hidden text-plum sm:block" />}
                                            <span className="sr-only">{done ? "Done: " : "Not yet: "}</span>
                                            {step.label}
                                        </span>
                                    </li>
                                );
                            })}
                        </ol>
                    )}

                    {(order.status === "PAID" || order.status === "PACKED") && (
                        <p className="text-sm text-muted">
                            We dispatch within {shipping.dispatchDays}, and it usually reaches you within {shipping.deliveryDays} after
                            that. We'll email you the tracking link.
                        </p>
                    )}

                    {shipped && (
                        <Card title="Tracking">
                            <p>
                                Courier: {order.courierName}<br />
                                Tracking number: {order.trackingNumber}
                                {order.shippedAt && <><br />Shipped on {formatDate(order.shippedAt)}</>}
                                {order.deliveredAt && <><br />Delivered on {formatDate(order.deliveredAt)}</>}
                            </p>
                            {order.trackingUrl && (
                                <p className="mt-3"><a href={order.trackingUrl} target="_blank" rel="noreferrer" className={linkClass}>Track your parcel</a></p>
                            )}
                        </Card>
                    )}

                    <div className="grid gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                        <Card title="Items">
                            <ul className="divide-y divide-stone">
                                {order.items.map((item) => (
                                    <li key={item.id} className="flex gap-4 py-3 first:pt-0">
                                        {item.image
                                            ? <img src={sized(item.image, 160)} alt={item.productName} className="aspect-[2/3] w-16 shrink-0 rounded-box bg-sand object-cover" />
                                            : <div className="aspect-[2/3] w-16 shrink-0 rounded-box bg-sand" />}
                                        <p className="flex-1">
                                            <Link to={`/products/${item.slug}`} className="font-serif text-lg leading-snug hover:text-plum">{item.productName}</Link><br />
                                            <span className="text-muted">Size {item.size} × {item.quantity}</span>
                                        </p>
                                        <p>{formatPrice(item.price * item.quantity)}</p>
                                    </li>
                                ))}
                            </ul>
                            <dl className="mt-3 space-y-2 border-t border-stone pt-4">
                                <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatPrice(order.subtotal)}</dd></div>
                                {order.discount > 0 && <div className="flex justify-between gap-4 text-plum"><dt>Coupon: {order.offerName}</dt><dd className="shrink-0">−{formatPrice(order.discount)}</dd></div>}
                                <div className="flex justify-between"><dt>Shipping</dt><dd>{order.shippingCost ? formatPrice(order.shippingCost) : "Free"}</dd></div>
                                <div className="flex justify-between border-t border-stone pt-2 font-medium"><dt>{order.paidAt || order.refundNeeded || order.refundedAt ? "Total paid" : "Total"}</dt><dd>{formatPrice(order.totalAmount)}</dd></div>
                            </dl>
                        </Card>

                        <Card title="Delivering to">
                            <p>
                                {order.address.fullName}<br />
                                {order.address.addressLine1}<br />
                                {order.address.addressLine2 && <>{order.address.addressLine2}<br /></>}
                                {order.address.city}, {order.address.state} {order.address.pincode}<br />
                                Phone: {order.address.phone}
                            </p>
                        </Card>
                    </div>

                    {order.cancelUntil && <CancelForm order={order} onChange={setOrder} />}
                    {order.returnUntil && <ReturnForm order={order} onChange={setOrder} />}

                    <p className="text-sm text-muted">
                        Need help with this order? <Link to="/contact" className={linkClass}>Contact us</Link> and mention
                        order #{order.number}.
                    </p>
                </div>
            </Container>
        </>
    );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="rounded-card border border-stone bg-white p-5 text-sm leading-relaxed sm:p-6">
            <h2 className="mb-4 text-2xl">{title}</h2>
            {children}
        </section>
    );
}

// What happened with a cancellation, return or refund, in plain words.
function OrderOutcome({ order }: { order: OrderView }) {
    const refund = order.refundedAt
        ? <p>We refunded {formatPrice(order.refundAmount ?? 0)} on {formatDate(order.refundedAt)} to your original payment
            method{order.refundReference && <> (reference {order.refundReference})</>}. Banks can take
            {" "}{returns.refundDays} to show it.</p>
        : order.refundNeeded && order.status === "RETURNED"
            ? <p>We'll send you a replacement, or, if it's out of stock, refund you to your original payment
                method within {returns.refundDays}. We'll be in touch.</p>
        : order.refundNeeded
            ? <p>We'll refund you to your original payment method within {returns.refundDays}, and email you when it's done.</p>
            : null;

    if (order.status === "CANCELLED" && soldOutBeforePayment(order)) {
        return (
            <Notice>
                <p>
                    Sorry, this item sold out before your payment reached us, so the order was
                    cancelled. Your full payment of {formatPrice(order.totalAmount)} will be refunded.
                </p>
                {refund}
            </Notice>
        );
    }

    if (neverPaid(order)) {
        return (
            <Notice>
                <p>
                    This order wasn't placed, because no payment reached us in time. If money did leave your
                    account, <Link to="/contact" className={linkClass}>contact us</Link> with order #{order.number} and we'll sort it out.
                </p>
            </Notice>
        );
    }

    const declined = order.requestDeclineNote && order.status !== "CANCELLATION_REQUESTED" && order.status !== "RETURN_REQUESTED";
    const hasNews = order.status === "CANCELLATION_REQUESTED" || order.status === "RETURN_REQUESTED"
        || order.status === "CANCELLED" || order.status === "RETURNED" || declined || refund;
    if (!hasNews) return null;

    return (
        <Notice className="space-y-2">
            {order.status === "CANCELLATION_REQUESTED" && order.cancelRequestedAt && (
                <p>You asked to cancel this order on {formatDateTime(order.cancelRequestedAt)}. We'll confirm by email shortly.</p>
            )}
            {order.status === "RETURN_REQUESTED" && order.returnRequestedAt && (
                <p>
                    You asked to return this order on {formatDate(order.returnRequestedAt)}. If you
                    haven't yet, email photos or an unboxing video
                    to <a href={`mailto:${business.email}`} className={linkClass}>{business.email}</a> with
                    your order number. We'll be in touch about sending it back.
                </p>
            )}
            {order.status === "CANCELLED" && order.cancelledAt && <p>This order was cancelled on {formatDate(order.cancelledAt)}.</p>}
            {order.status === "RETURNED" && order.returnedAt && <p>We received your return on {formatDate(order.returnedAt)}.</p>}
            {order.replacementSentAt && <p>We sent you a replacement on {formatDate(order.replacementSentAt)}.</p>}
            {declined && <p>We couldn't accept your request: {order.requestDeclineNote}</p>}
            {refund}
        </Notice>
    );
}

// Reached from "we're still confirming it with the bank". Asks once by itself,
// then whenever they tap.
function PendingPayment({ order, onChange }: FormProps) {
    const [busy, setBusy] = useState(true);
    const [asked, setAsked] = useState(0);

    useEffect(() => {
        let live = true;
        authFetch(`/orders/${order.id}/confirm-payment`, { method: "POST" })
            .then(async (data) => {
                if (!data.status || data.status === "PENDING") return;
                const latest = await authFetch(`/orders/${order.id}`);
                if (!live || !latest.order) return;
                announceCartChange();
                onChange(latest.order);
            })
            .catch(() => { /* they can ask again */ })
            .finally(() => { if (live) setBusy(false); });
        return () => { live = false; };
    }, [order.id, asked, onChange]);

    return (
        <Notice>
            <p>
                We haven't had your payment confirmed yet. If you've just paid, it can take a few minutes, so
                please don't pay again. We'll email you as soon as it's confirmed.
            </p>
            <p className="mt-2">Closed the payment window without paying? <Link to="/checkout" className={linkClass}>Go back to checkout</Link></p>
            <button type="button" disabled={busy} onClick={() => { setBusy(true); setAsked((n) => n + 1); }}
                className="mt-1 min-h-11 font-medium underline decoration-muted/60 underline-offset-4 disabled:text-muted disabled:no-underline">
                {busy ? "Checking…" : "Check again"}
            </button>
        </Notice>
    );
}

type FormProps = { order: OrderView; onChange: (order: OrderView) => void };

function CancelForm({ order, onChange }: FormProps) {
    const [reason, setReason] = useState("");
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);

    async function submit() {
        if (!window.confirm(`Cancel order #${order.number}?`)) return;

        setBusy(true);
        setMessage("");
        try {
            const data = await authFetch(`/orders/${order.id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) });
            if (data.order) onChange(data.order);
            else setMessage(data.error ?? "Something went wrong");
        } catch (err) {
            setMessage(failureMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Card title="Cancel this order">
            <p className="text-muted">You can cancel until {formatDateTime(order.cancelUntil!)}. You'll get a full refund.</p>
            <Field label="Reason (optional)" className="mt-4">
                <textarea value={reason} maxLength={500} rows={3} className={inputClass} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <Button variant="secondary" className="mt-4" onClick={submit} disabled={busy}>{busy ? "Sending…" : "Cancel order"}</Button>
            {message && <Notice tone="error" className="mt-4">{message}</Notice>}
        </Card>
    );
}

function ReturnForm({ order, onChange }: FormProps) {
    const [reason, setReason] = useState("");
    const [details, setDetails] = useState("");
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);

    async function submit() {
        if (!reason) {
            setMessage("Choose a reason for the return.");
            return;
        }

        setBusy(true);
        setMessage("");
        try {
            const data = await authFetch(`/orders/${order.id}/return`, { method: "POST", body: JSON.stringify({ reason, details }) });
            if (data.order) onChange(data.order);
            else setMessage(data.error ?? "Something went wrong");
        } catch (err) {
            setMessage(failureMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Card title="Return this order">
            <p className="text-muted">
                If your item arrived damaged or defective, or we sent the wrong item or size, you can
                ask for a return until {formatDate(order.returnUntil!)}. We'll send a replacement, or
                refund you if it's out of stock. We don't take returns for a change of mind or the
                wrong size ordered. See our <Link to="/refunds" className={linkClass}>returns policy</Link>.
            </p>
            <Field label="Reason" className="mt-4">
                <select value={reason} className={selectClass} onChange={(e) => setReason(e.target.value)}>
                    <option value="">Choose one…</option>
                    {RETURN_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
            </Field>
            <Field label="What's wrong with it? (optional)" className="mt-4">
                <textarea value={details} maxLength={500} rows={3} className={inputClass} onChange={(e) => setDetails(e.target.value)} />
            </Field>
            <p className="mt-4 text-muted">
                Then email photos or an unboxing video
                to <a href={`mailto:${business.email}`} className={linkClass}>{business.email}</a> with your order number.
            </p>
            <Button variant="secondary" className="mt-4" onClick={submit} disabled={busy}>{busy ? "Sending…" : "Request a return"}</Button>
            {message && <Notice tone="error" className="mt-4">{message}</Notice>}
        </Card>
    );
}

export default OrderDetail
