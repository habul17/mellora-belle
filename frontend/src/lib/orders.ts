// The shape GET /orders, GET /orders/:id and GET /admin/orders send back
// (backend/src/lib/orderView.ts builds it).

export type OrderStatus =
    | "PENDING" | "PAID" | "PACKED" | "SHIPPED" | "DELIVERED"
    | "CANCELLATION_REQUESTED" | "CANCELLED" | "RETURN_REQUESTED" | "RETURNED";

export type OrderItemView = {
    id: string;
    productName: string;
    slug: string;
    image: string | null;
    size: string;
    quantity: number;
    price: number;
};

export type OrderView = {
    id: string;
    number: number;
    status: OrderStatus;
    refundNeeded: boolean;
    subtotal: number;
    discount: number;
    offerName: string | null;
    shippingCost: number;
    totalAmount: number;
    createdAt: string;
    paidAt: string | null;
    shippedAt: string | null;
    deliveredAt: string | null;
    courierName: string | null;
    trackingNumber: string | null;
    trackingUrl: string | null;
    // Null hides the Cancel / Return button.
    cancelUntil: string | null;
    returnUntil: string | null;
    cancelRequestedAt: string | null;
    returnRequestedAt: string | null;
    requestReason: string | null;
    requestDeclineNote: string | null;
    cancelledAt: string | null;
    returnedAt: string | null;
    refundedAt: string | null;
    refundAmount: number | null;
    refundReference: string | null;
    replacementSentAt: string | null;
    address: {
        fullName: string;
        phone: string;
        addressLine1: string;
        addressLine2: string | null;
        city: string;
        state: string;
        pincode: string;
    };
    items: OrderItemView[];
};

export type ShipmentStatus = "BOOKING" | "BOOKED" | "FAILED" | "CANCELLING" | "CANCELLED";

// The Shiprocket booking (backend/src/lib/shipments.ts).
export type ShipmentView = {
    status: ShipmentStatus;
    awb: string | null;
    courierName: string | null;
    labelUrl: string | null;
    pickupRequestedAt: string | null;
    pickupScheduledFor: string | null;
    bookedAt: string | null;
    attempts: number;
    lastError: string | null;
    courierStatus: string | null;
    courierStatusAt: string | null;
};

export type AdminOrderView = OrderView & {
    customerEmail: string;
    razorpayPaymentId: string | null;
    shipment: ShipmentView | null;
};

// Courier updates that need the owner to step in (in the Shiprocket panel).
export function courierProblem(status: string | null) {
    return !!status && /RTO|LOST|DAMAGED|DESTROYED|UNDELIVERED|EXCEPTION|ERROR|UNTRACEABLE|DISPOSED|CANCEL/.test(status);
}

// The steps a customer sees an order move through, in order.
export const ORDER_STEPS: { status: OrderStatus; label: string }[] = [
    { status: "PAID", label: "Confirmed" },
    { status: "PACKED", label: "Packed" },
    { status: "SHIPPED", label: "Shipped" },
    { status: "DELIVERED", label: "Delivered" },
];

// Must match RETURN_REASONS in backend/src/lib/orderRequests.ts.
export const RETURN_REASONS = ["Damaged or defective", "Wrong item or size sent", "Not as described"];

export function statusLabel(order: OrderView) {
    const ended = order.status === "CANCELLED" ? "Cancelled" : order.status === "RETURNED" ? "Returned" : null;

    if (neverPaid(order)) return "Not placed";
    if (ended && order.refundedAt) return `${ended} – refunded`;
    if (order.replacementSentAt) return "Returned – replaced";
    // A return can still end in a replacement, so only a cancellation says
    // a refund is coming.
    if (order.status === "CANCELLED" && order.refundNeeded) return "Cancelled – refund in progress";
    if (ended) return ended;
    if (order.status === "PENDING") return "Awaiting payment";
    if (order.status === "CANCELLATION_REQUESTED") return "Cancellation requested";
    if (order.status === "RETURN_REQUESTED") return "Return requested";

    return ORDER_STEPS.find((step) => step.status === order.status)?.label ?? order.status;
}

// An order the customer paid for that was cancelled by the payment code
// because its items sold out first, rather than on request.
export function soldOutBeforePayment(order: OrderView) {
    return order.status === "CANCELLED" && !order.cancelledAt && !order.cancelRequestedAt && (order.refundNeeded || !!order.refundedAt);
}

// Never paid, so it was never placed: the hold on its items just ran out.
export function neverPaid(order: OrderView) {
    return order.status === "CANCELLED" && !order.paidAt && !order.refundNeeded && !order.refundedAt;
}

export function formatDateTime(iso: string) {
    return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function formatDate(iso: string) {
    return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function itemsSummary(order: OrderView) {
    return order.items.map((item) => `${item.productName} (${item.size}) × ${item.quantity}`).join(", ");
}

// Olive once it's arrived, plum while something needs doing, grey when it's over.
export function toneFor(order: OrderView) {
    if (order.status === "DELIVERED") return "bg-olive-soft text-olive";
    if (order.status === "CANCELLED" || order.status === "RETURNED") return "bg-stone/60 text-muted";
    if (order.status === "PENDING") return "bg-rust-soft text-rust";
    return "bg-plum-soft text-plum";
}
