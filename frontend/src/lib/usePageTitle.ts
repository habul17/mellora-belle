import { useEffect } from "react"

const SITE_NAME = "Mellora Belle";
const SITE_URL = "https://www.mellorabelle.com";
const DEFAULT_TITLE = "Mellora Belle | Designer kurthis and co-ord sets";
const DEFAULT_DESCRIPTION = document.querySelector<HTMLMetaElement>('meta[name="description"]')?.content ?? "";

// One tag in the page's head, added the first time it's needed.
function tag(selector: string, create: () => HTMLElement) {
    const found = document.head.querySelector<HTMLElement>(selector);
    if (found) return found;
    return document.head.appendChild(create());
}

// Sets the browser tab title and what Google reads about the current page.
// The shop also answers at its old vercel.app address, so each page names its
// one real address. missing: a page that isn't there, kept out of Google.
export function usePageTitle(title?: string | null, { description, missing = false }: { description?: string; missing?: boolean } = {}) {
    useEffect(() => {
        document.title = title ? `${title} | ${SITE_NAME}` : DEFAULT_TITLE;

        tag('meta[name="description"]', () => Object.assign(document.createElement("meta"), { name: "description" }))
            .setAttribute("content", description?.replace(/\s+/g, " ").trim().slice(0, 160) || DEFAULT_DESCRIPTION);

        const path = window.location.pathname.replace(/\/+$/, "") || "/";
        tag('link[rel="canonical"]', () => Object.assign(document.createElement("link"), { rel: "canonical" }))
            .setAttribute("href", SITE_URL + path);

        if (!missing) return;
        const robots = document.head.appendChild(Object.assign(document.createElement("meta"), { name: "robots", content: "noindex" }));
        return () => robots.remove();
    }, [title, description, missing]);
}
