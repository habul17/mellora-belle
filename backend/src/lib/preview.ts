import { siteUrl } from "./site.js"
import { store } from "./store.js"

// What WhatsApp, Instagram, Facebook and others show when a product's link is
// shared. They don't run the site's JavaScript, so frontend/vercel.json sends
// them (and only them) here instead of to the site.

type PreviewProduct = { name: string; slug: string; description: string; basePrice: number; images: string[] };

const escapeHtml = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// The whole photo on the shop's sand colour, at the wide shape the apps use.
function previewImage(url: string) {
    return url.replace("/image/upload/", "/image/upload/c_pad,b_rgb:f2ece3,w_1200,h_630,f_jpg,q_auto/");
}

const SHOP_PHOTO = "https://res.cloudinary.com/ozdnlp8w/image/upload/v1787977479/IMG_6654.jpg";

// Without a product (a mistyped link, or the database is off): the shop itself.
export function previewHtml(product: PreviewProduct | null) {
    const url = siteUrl() + (product ? `/products/${encodeURIComponent(product.slug)}` : "/");
    const title = product ? `${product.name} | ₹${product.basePrice.toLocaleString("en-IN")}` : `${store.name} | Designer kurthis and co-ord sets`;
    const text = product
        ? product.description.replace(/\s+/g, " ").trim().slice(0, 160)
        : "Bold floral prints, shipped across India. Free shipping on 2 or more items.";
    const image = previewImage(product?.images[0] ?? SHOP_PHOTO);
    const [t, d, i, u] = [title, text, image, url].map(escapeHtml);

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${t}</title>
<meta name="description" content="${d}">
<meta property="og:type" content="${product ? "product" : "website"}">
<meta property="og:site_name" content="${store.name}">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:url" content="${u}">
<meta property="og:image" content="${i}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
</head>
<body><h1>${t}</h1><p>${d}</p><p><a href="${u}">${store.name}</a></p></body>
</html>
`;
}
