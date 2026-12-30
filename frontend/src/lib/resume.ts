import type { TrackedItem } from "./analytics"

// Paying and logging in both send customers to another app (their UPI app,
// their email). Phones often reload the page when they come back, so what was
// going on is kept in this tab, and given up after a while.
function keep<T extends object>(key: string, minutes: number) {
    return {
        save(value: T) {
            try { sessionStorage.setItem(key, JSON.stringify({ ...value, at: Date.now() })); } catch { /* storage blocked */ }
        },
        read(): (T & { at: number }) | null {
            try {
                const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
                return saved && Date.now() - saved.at < minutes * 60_000 ? saved : null;
            } catch {
                return null;
            }
        },
        clear() {
            try { sessionStorage.removeItem(key); } catch { /* storage blocked */ }
        },
    };
}

export type PaidOrder = { id: string; number: number; totalAmount: number; shippingCost: number };

// The order whose payment window was opened, and what to report once it's paid.
// closed: the customer closed the window without paying.
export const paymentOpened = keep<{ order: PaidOrder; items: TrackedItem[]; closed?: boolean }>("paymentOpened", 60);

// The email a login code went to. The code works for 10 minutes.
export const codeSentTo = keep<{ email: string }>("codeSentTo", 10);

// The admin's open product form ("new", or the product's id): a phone reload,
// or a look at another page, doesn't lose what was typed.
export const productForm = keep<{ id: string; draft: object; opened: object }>("productForm", 24 * 60);

// The coupon cards closed so far (components/Coupons.tsx).
export const closedCoupons = keep<{ keys: string }>("closedCoupons", 24 * 60);

// The address being typed at checkout, and whose it is: the phone may be shared.
// filledState: the state filled in from the pincode, if it was.
export const addressDraft = keep<{ userId: string; address: object; filledState: string }>("addressDraft", 24 * 60);
