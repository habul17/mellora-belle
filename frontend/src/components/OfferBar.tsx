import { useEffect, useState } from "react"
import { useLocation } from "react-router-dom"
import { shipping } from "../lib/business"
import { formatPrice } from "../lib/format"
import { possibleOffers } from "../lib/offers"
import { useSeenCatalog } from "../lib/useProducts"

const EACH_MS = 4500;

// The line above the header: free shipping, then each coupon that's on, in
// turn. It stands still under the mouse, for people who ask for less movement,
// and while paying.
function OfferBar() {
    const { pathname } = useLocation();
    const catalog = useSeenCatalog();
    const [turn, setTurn] = useState(0);
    const [held, setHeld] = useState(false);

    const lines = [`Free shipping across India on ${shipping.freeFromItems}+ items`];
    if (catalog && pathname !== "/checkout") {
        for (const { minItems, minCategories, discount, code } of possibleOffers(catalog.offers, catalog.products)) {
            lines.push(`Any ${minCategories > 1 ? `${minCategories} categories` : `${minItems} items`}: ${formatPrice(discount)} off · ${code}`);
        }
    }
    const moving = lines.length > 1 && !held;

    useEffect(() => {
        if (!moving || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const timer = setInterval(() => setTurn((now) => now + 1), EACH_MS);
        return () => clearInterval(timer);
    }, [moving]);

    const showing = turn % lines.length;
    return (
        <aside aria-label="Offers" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}
            className="overflow-hidden bg-ink px-4 py-2 text-center text-[11px] tracking-[0.14em] text-ivory uppercase">
            {/* Screen readers get the whole list, not one that keeps changing. */}
            <ul className="sr-only">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
            <p key={showing} data-offer-line aria-hidden="true" className={turn > 0 ? "offer-line" : ""}>{lines[showing]}</p>
        </aside>
    );
}

export default OfferBar
