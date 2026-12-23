import { useEffect, useState } from "react"
import type { RefObject } from "react"

// Whether an element is on the screen. Says yes until it's known, so nothing
// flashes up first. again: what the element's page depends on.
export function useInView(ref: RefObject<HTMLElement | null>, again: unknown) {
    const [inView, setInView] = useState(true);

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const observer = new IntersectionObserver(([entry]) => setInView(entry!.isIntersecting));
        observer.observe(el);
        return () => observer.disconnect();
    }, [ref, again]);

    return inView;
}
