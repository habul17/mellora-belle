import { prisma } from "./prisma.js"

// Every paid order as a spreadsheet file, for the accounts and as the owner's
// own copy of what was sold to whom.

const HEADINGS = ["Order", "Paid on", "Status", "Name", "Phone", "Email", "Address", "City", "State", "Pincode", "Items",
    "Subtotal", "Offer", "Discount", "Shipping", "Total", "Refunded", "Courier", "Tracking number"];

function cell(value: string | number | null | undefined) {
    let text = String(value ?? "");
    // Excel runs a cell that starts like this as a formula, and customers
    // choose what's in their name and address.
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
}

const indianDate = (date: Date | null) => date
    ? date.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })
    : "";

export async function ordersCsv() {
    const orders = await prisma.order.findMany({
        where: { payment: { status: "PAID" } },
        include: { user: { select: { email: true } }, items: { include: { variant: { include: { product: { select: { name: true } } } } } } },
        orderBy: { number: "desc" },
    });

    const rows = orders.map((order) => [
        order.number, indianDate(order.paidAt), order.status, order.fullName, order.phone, order.user.email,
        [order.addressLine1, order.addressLine2].filter(Boolean).join(", "), order.city, order.state, order.pincode,
        order.items.map((item) => `${item.quantity} x ${item.variant.product.name} (${item.variant.size})`).join("; "),
        order.subtotal, order.offerName, order.discount, order.shippingCost, order.totalAmount, order.refundAmount ?? 0,
        order.courierName, order.trackingNumber,
    ]);

    // The first character tells Excel the file is UTF-8.
    return "\uFEFF" + [HEADINGS, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
