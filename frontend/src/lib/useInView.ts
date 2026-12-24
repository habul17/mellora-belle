import { useEffect, useState } from "react"
import type { RefObject } from "react"

// Nearly all of it: a button cut off by the edge of the screen doesn't count.
const WHOLE = 0.95;

// Whether an element is on the screen. Says yes until it's known, so nothing
// flashes up first. again: what the element's page depends on.
export function useInView(ref: RefObject<HTMLElement | null>, again: unknown) {
    const [inView, setInView] = useState(true);

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const observer = new IntersectionObserver(([entry]) => setInView(entry!.intersectionRatio >= WHOLE), { threshold: [0, WHOLE] });
        observer.observe(el);
        return () => observer.disconnect();
    }, [ref, again]);

    return inView;
}
