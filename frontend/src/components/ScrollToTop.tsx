import { useEffect, useRef } from "react"
import { useLocation, useNavigationType } from "react-router-dom"

// Following a link to another page starts it at the top, as on a normal
// website. Back and Forward ("POP") are left alone so the browser can put
// the visitor back where they were, and so is a page that only updates its own
// address (searching the shop).
function ScrollToTop() {
    const { pathname, key } = useLocation();
    const navigationType = useNavigationType();
    const lastPath = useRef(pathname);

    useEffect(() => {
        const moved = lastPath.current !== pathname;
        lastPath.current = pathname;
        if (navigationType === "PUSH" || (navigationType === "REPLACE" && moved)) window.scrollTo(0, 0);
    }, [pathname, key, navigationType]);

    return null;
}

export default ScrollToTop
