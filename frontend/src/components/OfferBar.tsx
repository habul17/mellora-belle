import { useLocation } from "react-router-dom"
import { shipping } from "../lib/business"
import { formatPrice } from "../lib/format"
import { possibleOffers } from "../lib/offers"
import { useSeenCatalog } from "../lib/useProducts"

// Enough lines to be wider than any screen, so the loop never shows a gap.
const MIN_ITEMS = 12;
const SECONDS_EACH = 7;

// The line above the header: free shipping and each coupon that's on, sliding
// past in a loop. It stops under the mouse, and stands still for people who ask
// for less movement and while paying.
function OfferBar() {
    const { pathname } = useLocation();
    const catalog = useSeenCatalog();

    const lines = [`Free shipping across India on ${shipping.freeFromItems}+ items`];
    if (catalog && pathname !== "/checkout") {
        for (const { minItems, minCategories, discount, code } of possibleOffers(catalog.offers, catalog.products)) {
            lines.push(`Any ${minCategories > 1 ? `${minCategories} categories` : `${minItems} items`}: ${formatPrice(discount)} off · ${code}`);
        }
    }
    const loop = Array.from({ length: Math.ceil(MIN_ITEMS / lines.length) }, () => lines).flat();

    return (
        <aside aria-label="Offers" className="offer-bar overflow-hidden bg-ink py-2 text-center text-[11px] tracking-[0.14em] text-ivory uppercase">
            {/* Screen readers get the list once, not the copies that slide past. */}
            <ul className="sr-only">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
            <p aria-hidden="true" className={lines.length > 1 ? "hidden px-4 motion-reduce:block" : "px-4"}>{lines[0]}</p>
            {lines.length > 1 && (
                <div data-offer-track aria-hidden="true" className="offer-track ml-4 flex w-max motion-reduce:hidden"
                    style={{ animationDuration: `${loop.length * SECONDS_EACH}s` }}>
                    {[...loop, ...loop].map((line, i) => (
                        <span key={i} className="flex shrink-0 items-center whitespace-nowrap">
                            {line}
                            <span className="mx-8 size-1 rounded-full bg-gold" />
                        </span>
                    ))}
                </div>
            )}
        </aside>
    );
}

export default OfferBar
