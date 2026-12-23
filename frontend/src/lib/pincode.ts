import { shipping } from "./business"

// The state a pincode is in, by its first digits (India Post's circles). Left
// out where one group covers two states (160 is Chandigarh and Mohali); the
// customer then picks it.
const STATES: [from: number, to: number, state: string][] = [
    [110, 110, "Delhi"], [121, 136, "Haryana"], [140, 159, "Punjab"],
    [171, 177, "Himachal Pradesh"], [180, 193, "Jammu and Kashmir"], [194, 194, "Ladakh"],
    [201, 243, "Uttar Pradesh"], [248, 249, "Uttarakhand"], [250, 261, "Uttar Pradesh"], [263, 263, "Uttarakhand"],
    [264, 285, "Uttar Pradesh"], [301, 345, "Rajasthan"], [360, 361, "Gujarat"], [363, 395, "Gujarat"],
    [400, 402, "Maharashtra"], [403, 403, "Goa"], [404, 445, "Maharashtra"], [450, 488, "Madhya Pradesh"],
    [490, 497, "Chhattisgarh"], [500, 506, "Telangana"], [508, 509, "Telangana"], [515, 532, "Andhra Pradesh"],
    [534, 535, "Andhra Pradesh"], [560, 591, "Karnataka"], [600, 604, "Tamil Nadu"], [606, 606, "Tamil Nadu"],
    [608, 608, "Tamil Nadu"], [610, 643, "Tamil Nadu"], [670, 672, "Kerala"], [674, 681, "Kerala"], [683, 695, "Kerala"],
    [700, 736, "West Bengal"], [737, 737, "Sikkim"], [741, 743, "West Bengal"], [744, 744, "Andaman and Nicobar Islands"],
    [751, 770, "Odisha"], [781, 788, "Assam"], [790, 792, "Arunachal Pradesh"], [793, 794, "Meghalaya"],
    [795, 795, "Manipur"], [796, 796, "Mizoram"], [797, 798, "Nagaland"], [799, 799, "Tripura"],
    [800, 805, "Bihar"], [825, 835, "Jharkhand"], [841, 855, "Bihar"],
];

const complete = (pincode: string) => /^[1-8]\d{5}$/.test(pincode);

export function stateForPincode(pincode: string) {
    if (!complete(pincode)) return null;
    const area = Number(pincode.slice(0, 3));
    return STATES.find(([from, to]) => area >= from && area <= to)?.[2] ?? null;
}

// What shipping will cost, or null until the pincode is typed in. Only shown;
// checkout charges what backend/src/lib/shipping.ts says, and its zones must
// match these.
export function shippingEstimate(pincode: string, items: number) {
    if (items >= shipping.freeFromItems) return 0;
    if (!complete(pincode)) return null;
    const region = Number(pincode.slice(0, 2));
    if (region >= 60 && region <= 64) return shipping.rates.tamilNadu;
    if ([18, 19, 78, 79].includes(region) || pincode.startsWith("737")) return shipping.rates.remote;
    return shipping.rates.restOfIndia;
}
