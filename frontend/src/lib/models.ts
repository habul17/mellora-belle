import type { Product } from "./products"

// The dresses on the home page's rail: each one is a 3D model, made from its
// photos and saved as pictures of it turning, 00 from the front to the last one
// from the side. A dress without a model isn't on the rail.
const files = import.meta.glob<string>("../assets/rail/*/*.webp", { eager: true, query: "?url", import: "default" });

// Which dress a model is of: part of the name of any one of its photos.
const PHOTOS: Record<string, RegExp> = {
    midnight: /IMG_(6540|6649|6652|6654)/,
    ocean: /IMG_(6513|6514|6517|6520)/,
    olive: /IMG_(6692|6694|6696|6700|6701|6708|6713)/,
    pink: /2026-10-19_at_01\.53\.37/,
    noir: /IMG_5655/,
    vanilla: /IMG_5651/,
    oceanic: /IMG_5672/,
    rose: /IMG_8591/,
    elephant: /2026-10-19_at_00\.00\.30_1/,
};

const MODELS = Object.entries(PHOTOS).map(([name, photo]) => ({
    photo,
    frames: Object.keys(files).filter((file) => file.includes(`/${name}/`)).sort().map((file) => files[file]!),
}));

export function modelOf(product: Product) {
    const frames = MODELS.find((m) => product.images.some((url) => m.photo.test(url)))?.frames;
    return frames?.length ? frames : null;
}
