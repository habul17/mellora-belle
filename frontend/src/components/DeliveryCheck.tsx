import { useState } from "react"
import { shipping } from "../lib/business"
import { formatPrice } from "../lib/format"
import { shippingEstimate, stateForPincode } from "../lib/pincode"
import { inputClass } from "../lib/styles"
import { onlyDigits } from "../lib/typed"
import { Field } from "./ui"

// What shipping costs and how long it takes, before anyone has to log in to
// find out. Worked out here in the browser; the pincode isn't kept or sent.
export function DeliveryCheck() {
    const [pincode, setPincode] = useState("");
    const cost = shippingEstimate(pincode, 1);
    const state = stateForPincode(pincode);

    return (
        <div className="mt-6" data-delivery-check>
            <Field label="Check delivery to your pincode">
                <input className={inputClass} inputMode="numeric" autoComplete="postal-code" placeholder="6 digits"
                    value={pincode} onChange={(e) => setPincode(onlyDigits(e.target.value, 6))} />
            </Field>
            <p role="status" className="text-sm leading-relaxed text-muted">
                {pincode.length === 6 && (
                    <span className="mt-2 block">
                        {cost === null ? "Sorry, we don't deliver to this pincode yet." : (
                            <>
                                <span className="text-ink">{state && `${state}: `}{formatPrice(cost)} for {shipping.paidItems}, free for {shipping.freeFromItems} or more.</span>
                                {" "}Dispatched within {shipping.dispatchDays}, then usually {shipping.deliveryDays} to reach you.
                            </>
                        )}
                    </span>
                )}
            </p>
        </div>
    );
}
