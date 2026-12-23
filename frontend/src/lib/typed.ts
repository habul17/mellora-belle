// Tidies what people type, paste or let the phone fill in.

// "+91 98765 43210", "098765 43210" and "9876543210" all become 9876543210.
// Left longer than 10 digits when it can't be an Indian mobile number, so the
// form points it out instead of quietly cutting it.
export function cleanPhone(value: string) {
    let digits = value.replace(/\D/g, "").replace(/^0+/, "");
    if (digits.length >= 12 && digits.startsWith("91")) digits = digits.slice(2).replace(/^0+/, "");
    return digits.slice(0, 13);
}

export const onlyDigits = (value: string, max: number) => value.replace(/\D/g, "").slice(0, max);

const DOMAIN_TYPOS: Record<string, string> = {
    "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gamil.com": "gmail.com", "gmal.com": "gmail.com",
    "gmil.com": "gmail.com", "gnail.com": "gmail.com", "gmaill.com": "gmail.com", "gmail.co": "gmail.com",
    "gmail.cm": "gmail.com", "gmail.om": "gmail.com", "gmail.in": "gmail.com", "gmail.co.in": "gmail.com",
    "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "yhoo.com": "yahoo.com",
    "hotmial.com": "hotmail.com", "hotmai.com": "hotmail.com", "outlok.com": "outlook.com", "outloo.com": "outlook.com",
};

// A mistyped email never gets its code. The likely right one, or null.
export function emailSuggestion(email: string) {
    const [name, domain, ...rest] = email.trim().toLowerCase().split("@");
    if (!name || !domain || rest.length > 0) return null;
    const ending = domain.replace(/\.(con|cmo|ocm|vom|comm)$/, ".com");
    const fixed = DOMAIN_TYPOS[ending] ?? ending;
    return fixed === domain ? null : `${name}@${fixed}`;
}
