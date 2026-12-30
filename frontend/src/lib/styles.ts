// Class lists shared by many pages, kept here so every button and input on the
// site looks the same.

const BUTTON_BASE =
    "inline-flex items-center justify-center gap-2 rounded-box border px-7 py-3.5 text-[13px] leading-5 font-medium uppercase tracking-[0.16em] " +
    "transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50";

const BUTTON_VARIANTS = {
    primary: "border-ink bg-ink text-ivory hover:border-plum hover:bg-plum",
    secondary: "border-ink text-ink hover:bg-ink hover:text-ivory",
    light: "border-ivory bg-ivory text-ink hover:bg-white",
};

export type ButtonVariant = keyof typeof BUTTON_VARIANTS;

export function buttonClass(variant: ButtonVariant = "primary", extra = "") {
    return `${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${extra}`;
}

// 16px text stops iPhones zooming in when a field is tapped.
export const inputClass =
    "block w-full rounded-box border border-stone bg-white px-3.5 py-3 text-base text-ink " +
    "placeholder:text-muted/60 transition-colors focus:border-ink focus:outline-none " +
    "disabled:bg-sand disabled:text-muted";

// The browser's own arrow is replaced, so a list looks the same on every phone
// and is as tall as the fields around it (index.css draws the arrow).
export const selectClass = `${inputClass} select-arrow pr-10`;

// A coupon's code, like a cut-out ticket.
export const codeClass = "inline-block rounded-tag border border-dashed border-plum/50 bg-ivory px-2 py-0.5 font-sans text-xs font-medium tracking-[0.12em] text-plum";

export const linkClass = "underline decoration-muted/60 underline-offset-4 transition-colors hover:decoration-ink";

// A small link that stands on its own: "← All orders", "View all", "Remove".
// Tall enough to tap.
export const capsLinkClass =
    "inline-flex min-h-11 items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] transition-colors hover:text-plum";

// "16% off", "Shipped".
export const badgeClass = "inline-block rounded-tag px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.14em]";

// One size for every page's title, one for the sections under it. Cards and
// dialogs use text-2xl.
export const pageTitleClass = "text-4xl leading-tight sm:text-5xl";
export const sectionTitleClass = "text-3xl leading-tight sm:text-4xl";

// The gap between the header and a page's first line.
export const pageTopClass = "pt-8 sm:pt-14";

// Small uppercase label above headings and in tables.
const EYEBROW = "text-[11px] font-medium uppercase tracking-[0.22em]";
export const eyebrowClass = `${EYEBROW} text-muted`;
export const goldEyebrowClass = `${EYEBROW} text-gold`; // on dark plum

// How wide a page is. Chosen here, not with an extra max-w class: of two on one
// element the stylesheet's order decides which wins, not the one written last.
export const WIDTHS = { page: "max-w-6xl", order: "max-w-4xl", text: "max-w-3xl", form: "max-w-md" };
export const container = (width: keyof typeof WIDTHS = "page") => `mx-auto w-full px-4 sm:px-6 lg:px-8 ${WIDTHS[width]}`;
export const containerClass = container();
