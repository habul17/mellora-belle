import { useEffect, useState } from "react"
import type { RefObject } from "react"

// Nearly all of it: a button cut off by the edge of the screen doesn't count.
const WHOLE = 0.95;

// Whether an element is on the screen. Says yes until it's known, so nothing
// flashes up first. again: what the element's page depends on. below: how much
// of the screen under it, in pixels, has to be free too.
export function useInView(ref: RefObject<HTMLElement | null>, again: unknown, below = 0) {
    const [inView, setInView] = useState(true);

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const observer = new IntersectionObserver(([entry]) => setInView(entry!.intersectionRatio >= WHOLE), { threshold: [0, WHOLE], rootMargin: `0px 0px -${below}px` });
        observer.observe(el);
        return () => observer.disconnect();
    }, [ref, again, below]);

    return inView;
}
