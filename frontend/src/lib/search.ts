import type { Product } from "./products"

// People spell these words in many ways: kurti, kurthi, kurthis, co-ord,
// coord, cord set. Boil both sides down to the same letters before comparing.
export function simplify(text: string) {
    return text.toLowerCase()
        .replace(/co[\s-]*ord/g, "cord")
        .replace(/[^a-z0-9]+/g, " ")
        .replace(/th/g, "t")
        .replace(/kurta/g, "kurti")
        .trim();
}

// Every word typed must be somewhere in the name, category or colour, in any
// order. A plural "s" is ignored.
export function matches(product: Product, typed: string) {
    const colours = product.variants.map((v) => v.color).join(" ");
    const text = simplify(`${product.name} ${product.category?.name ?? ""} ${colours}`);
    return simplify(typed).split(" ").every((word) => text.includes(word) || (word.length > 3 && text.includes(word.replace(/e?s$/, ""))));
}
