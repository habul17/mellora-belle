import type { Offer } from "../lib/offers"
import { formatPrice } from "../lib/format"
import { shipping } from "../lib/business"
import { eyebrowClass, sectionTitleClass } from "../lib/styles"
import { ButtonLink, Container } from "./ui"

// The combo offers on the home page, only while the admin has any switched on.
export function OffersSection({ offers }: { offers: Offer[] }) {
    if (offers.length === 0) return null;

    return (
        <section className="pt-16 sm:pt-24" aria-labelledby="offers-title">
            <Container>
                <div className="border border-gold/50 bg-white px-5 py-10 text-center sm:px-10 sm:py-14">
                    <p className={eyebrowClass}>Combo offers</p>
                    <h2 id="offers-title" className={`mt-3 ${sectionTitleClass}`}>More styles, more savings</h2>
                    <ul className="mx-auto mt-8 flex max-w-4xl flex-col divide-y divide-stone sm:mt-10 sm:flex-row sm:divide-x sm:divide-y-0">
                        {offers.map((offer) => (
                            <li key={offer.id} className="flex flex-1 items-center justify-between gap-4 py-4 text-left sm:flex-col sm:justify-start sm:gap-2 sm:px-6 sm:py-2 sm:text-center">
                                <span>{offer.name}</span>
                                <strong className="shrink-0 font-serif text-3xl font-medium text-plum sm:order-first sm:text-4xl">{formatPrice(offer.discount)} off</strong>
                            </li>
                        ))}
                    </ul>
                    <p className="mx-auto mt-8 max-w-xl text-sm leading-relaxed text-muted">
                        Mix any styles and colours. The saving comes off in your cart, no code needed.
                        {offers.length > 1 && " One offer per order, always the biggest you qualify for."}
                        {offers.every((offer) => offer.minItems >= shipping.freeFromItems) && " Shipping is free too."}
                    </p>
                    <ButtonLink to="/shop" className="mt-8">Build your combo</ButtonLink>
                </div>
            </Container>
        </section>
    );
}
