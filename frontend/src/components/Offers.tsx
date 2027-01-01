import { shipsFree } from "../lib/offers"
import type { Offer } from "../lib/offers"
import { formatPrice } from "../lib/format"
import { eyebrowClass, goldEyebrowClass, sectionTitleClass } from "../lib/styles"
import { isNewYear } from "../lib/newYear"
import { CopyCode } from "./CopyCode"
import { NewYear } from "./NewYear"
import { ButtonLink, Container } from "./ui"

// The coupons on the home page, only while the admin has any switched on. For
// New Year the box is a night sky, in the plum and gold of the brand.
export function OffersSection({ offers }: { offers: Offer[] }) {
    if (offers.length === 0) return null;
    const quiet = isNewYear ? "text-ivory/75" : "text-muted";

    return (
        <section className="pt-16 sm:pt-24" aria-labelledby="offers-title">
            <Container>
                <div className={`rounded-card border border-gold/50 px-5 py-10 text-center sm:px-10 sm:py-14 ${isNewYear ? "bg-plum-dark text-ivory" : "bg-white"}`}>
                    {isNewYear && <NewYear />}
                    <p className={isNewYear ? goldEyebrowClass : eyebrowClass}>{isNewYear ? "New Year offer" : "Coupons"}</p>
                    <h2 id="offers-title" className={`mt-3 ${sectionTitleClass}`}>More styles. More choices. More savings!</h2>
                    <ul className={`mx-auto mt-8 flex max-w-4xl flex-col divide-y ${isNewYear ? "divide-ivory/15" : "divide-stone"} sm:mt-10 sm:flex-row sm:divide-x sm:divide-y-0`}>
                        {offers.map((offer) => (
                            <li key={offer.id} className="flex flex-1 items-center justify-between gap-4 py-4 text-left sm:flex-col sm:justify-start sm:gap-2 sm:px-6 sm:py-2 sm:text-center">
                                <span>{offer.name}<span className="block"><CopyCode code={offer.code} className={`my-1.5 ${isNewYear ? "focus-visible:outline-gold" : ""}`} /></span>{shipsFree(offer) && <span className={`block text-sm ${quiet}`}>Free shipping too</span>}</span>
                                <strong className={`shrink-0 pr-1 font-serif text-3xl font-medium lining-nums sm:order-first sm:pr-0 sm:text-4xl ${isNewYear ? "text-gold" : "text-plum"}`}>{formatPrice(offer.discount)} off</strong>
                            </li>
                        ))}
                    </ul>
                    <p className={`mx-auto mt-8 max-w-xl text-sm leading-relaxed text-pretty ${quiet}`}>
                        Mix any styles and colours. Your coupon applies by itself in the cart.
                        {offers.length > 1 && " One per order, always the biggest you qualify for."}
                    </p>
                    <ButtonLink to="/shop" variant={isNewYear ? "light" : "primary"} className="mt-8 focus-visible:outline-gold">Build your combo</ButtonLink>
                </div>
            </Container>
        </section>
    );
}
