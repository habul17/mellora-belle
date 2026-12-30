import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import type { KeyboardEvent, MouseEvent, PointerEvent } from "react"
import { Link } from "react-router-dom"
import { ButtonLink, Container } from "./ui"
import { ChevronLeft, ChevronRight } from "./icons"
import type { Product } from "../lib/products"
import { isSoldOut } from "../lib/products"
import { formatPrice } from "../lib/format"
import { modelOf } from "../lib/models"
import { eyebrowClass, sectionTitleClass } from "../lib/styles"
import "./Rail.css"

// A rail with too little on it looks like a shop closing down.
const FEWEST = 3;
// A tag hangs on a piece when this many or fewer are left, all sizes together.
const LAST_FEW = 3;
// Moving the mouse this far while holding is a slide, not a click.
const SLIDE = 6;
// This close to its place, a piece counts as there: a slide can stop a pixel short.
const STILL = 0.06;
// How quickly a piece turns to the mouse, in milliseconds. Smaller is quicker.
const EASE = 110;
// On a phone, pieces this far from the open one get their turning pictures ready.
const NEAR = 2;

type Piece = { product: Product; frames: string[] };
// turn: 0 is the front, 1 the side. aside: moved out of the way, -1 left to 1 right.
type Pose = { turn: number; aside: number };

const hasMouse = () => matchMedia("(hover: hover) and (pointer: fine)").matches;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const smooth = (): ScrollBehavior => calm() ? "auto" : "smooth";

// The clothes, hanging side-on, each a 3D model of the real piece. One is turned
// to the front, with its name and price below. With a mouse it's the one pointed
// at; on a phone it's the one in the middle, turning as the rail slides under a
// finger. null: the products are still loading, so the hangers are empty.
export function Rail({ products }: { products: Product[] | null }) {
    const pieces = products?.flatMap((product) => {
        const model = isSoldOut(product) ? null : modelOf(product);
        return model ? [{ product, frames: model.frames, place: model.place }] : [];
    }).sort((a, b) => a.place - b.place) ?? null;
    if (pieces && pieces.length < FEWEST) return null;

    return (
        <section className="rail pt-16 sm:pt-24" aria-labelledby="rail-title">
            <Container className="text-center">
                <p className={eyebrowClass}>On the rail</p>
                <h2 id="rail-title" className={`mt-3 ${sectionTitleClass}`}>Find the one for you</h2>
            </Container>
            {pieces ? <Pieces key={pieces.map((p) => p.product.id).join()} pieces={pieces} /> : <EmptyRail />}
        </section>
    );
}

// Draws the pieces: which way each one faces, from the pictures that are here so far.
function useTurning(pieces: Piece[], open: number) {
    // Prices and stock can be fetched again while someone is looking; the models
    // stay, so the rail stays as it was left.
    const [models] = useState(() => pieces.map((p) => p.frames));
    const slide = useRef<HTMLUListElement>(null);
    const poses = useRef<{ now: Pose; goal: Pose }[]>([]);
    const pictures = useRef<(HTMLImageElement | undefined)[][]>([]);
    const running = useRef(0);
    const [near, setNear] = useState(false);
    const [seen, setSeen] = useState(false);

    const draw = useCallback((i: number) => {
        const piece = slide.current?.children[i] as HTMLElement | undefined, pose = poses.current[i]?.now;
        if (!piece || !pose) return;
        piece.style.setProperty("--turn", pose.turn.toFixed(3));
        piece.style.setProperty("--aside-by", pose.aside.toFixed(3));
        const here = pictures.current[i] ?? [], at = Math.round(pose.turn * (models[i]!.length - 1));
        // The nearest picture there is.
        let best = -1;
        here.forEach((picture, n) => { if (picture?.naturalWidth && (best < 0 || Math.abs(n - at) < Math.abs(best - at))) best = n; });
        const canvas = piece.querySelector("canvas")!, picture = here[best];
        if (!picture || canvas.dataset.frame === String(best)) return;
        canvas.dataset.frame = String(best);
        const box = canvas.getContext("2d")!;
        box.clearRect(0, 0, canvas.width, canvas.height);
        box.drawImage(picture, 0, 0, canvas.width, canvas.height);
    }, [models]);

    // at: which piece faces the front; 2.5 is halfway between two of them.
    const place = useCallback((at: number, gently: boolean) => {
        const before = poses.current;
        poses.current = models.map((_, i) => {
            const off = i - at, turn = Math.max(0, Math.min(1, (Math.abs(off) - STILL) / (1 - 2 * STILL)));
            const goal = { turn, aside: Math.sign(off) * turn };
            return { now: gently && before[i] ? before[i].now : goal, goal };
        });
        cancelAnimationFrame(running.current);
        if (!gently) return models.forEach((_, i) => draw(i));
        let last = performance.now();
        const step = (time: number) => {
            const part = 1 - Math.exp(-Math.max(0, time - last) / EASE);
            last = time;
            let moving = false;
            poses.current.forEach((pose, i) => {
                const { now, goal } = pose, turn = goal.turn - now.turn, aside = goal.aside - now.aside;
                if (!turn && !aside) return;
                const there = Math.abs(turn) + Math.abs(aside) < 0.004;
                pose.now = there ? goal : { turn: now.turn + turn * part, aside: now.aside + aside * part };
                moving ||= !there;
                draw(i);
            });
            if (moving) running.current = requestAnimationFrame(step);
        };
        running.current = requestAnimationFrame(step);
    }, [models, draw]);
    useEffect(() => () => cancelAnimationFrame(running.current), []);

    // Nothing is fetched until the rail is about to be seen, and the turning not
    // before it is: someone who never scrolls here doesn't pay for it.
    useEffect(() => {
        const row = slide.current!;
        const watch = (margin: string, there: (is: true) => void) => {
            const watcher = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) there(true); }, { rootMargin: margin });
            watcher.observe(row);
            return watcher;
        };
        const watchers = [watch("600px", setNear), watch("0px", setSeen)];
        return () => watchers.forEach((w) => w.disconnect());
    }, []);

    // First how everything hangs and the open one's front. The turning comes when
    // the page is done and the rail is on the screen, from the open one outwards; a
    // phone only gets the pieces next to the open one.
    useEffect(() => {
        if (!near) return;
        const get = (i: number, n: number) => {
            const row = pictures.current[i] ??= [];
            if (row[n]) return;
            const picture = row[n] = new Image();
            picture.fetchPriority = "low";
            picture.src = models[i]![n]!;
            // Unpacked before it's drawn, so a turn never stutters. One that didn't
            // arrive is asked for again the next time it's needed.
            picture.decode().then(() => draw(i), () => { row[n] = undefined; });
        };
        const turning = () => {
            const reach = hasMouse() ? models.length : NEAR;
            models.map((_, i) => i).filter((i) => Math.abs(i - open) <= reach).sort((a, b) => Math.abs(a - open) - Math.abs(b - open))
                .forEach((i) => models[i]!.forEach((_, n) => get(i, n)));
        };
        get(open, 0);
        models.forEach((frames, i) => get(i, frames.length - 1));
        if (!seen) return;
        if (document.readyState === "complete") return turning();
        window.addEventListener("load", turning, { once: true });
        return () => window.removeEventListener("load", turning);
    }, [near, seen, open, models, draw]);

    return { slide, place };
}

function Pieces({ pieces }: { pieces: Piece[] }) {
    const middle = Math.floor((pieces.length - 1) / 2);
    const [open, setOpen] = useState(middle);
    const { slide, place } = useTurning(pieces, open);
    // What was open when the finger or mouse went down, and whether it then slid.
    const press = useRef({ open: middle, slid: false });

    const turnTo = useCallback((at: number, gently: boolean) => {
        place(at, gently && !calm());
        setOpen(Math.round(at));
    }, [place]);

    const slideTo = useCallback((i: number, behavior: ScrollBehavior) => {
        const row = slide.current!, piece = row.children[i] as HTMLElement;
        row.scrollTo({ left: piece.offsetLeft + piece.offsetWidth / 2 - row.clientWidth / 2, behavior });
    }, [slide]);

    useLayoutEffect(() => {
        place(middle, false);
        slideTo(middle, "instant");
    }, [middle, place, slideTo]);

    useEffect(() => {
        const row = slide.current!;
        let frame = 0;
        const follow = () => {
            frame = 0;
            if (hasMouse()) return;
            const at = row.scrollLeft / (row.children[0] as HTMLElement).offsetWidth;
            turnTo(Math.max(0, Math.min(pieces.length - 1, at)), false);
        };
        const onScroll = () => { frame ||= requestAnimationFrame(follow); };
        row.addEventListener("scroll", onScroll, { passive: true });
        return () => {
            row.removeEventListener("scroll", onScroll);
            cancelAnimationFrame(frame);
        };
    }, [slide, pieces.length, turnTo]);

    // On a phone sliding does the turning, on the way there.
    function show(i: number) {
        if (i < 0 || i >= pieces.length) return;
        if (hasMouse()) turnTo(i, true);
        slideTo(i, smooth());
    }

    // Holding the mouse button down and moving slides the rail, like a finger does.
    function onPointerDown(e: PointerEvent) {
        press.current = { open, slid: false };
        if (e.pointerType !== "mouse" || e.button !== 0) return;
        const row = slide.current!, from = e.clientX, left = row.scrollLeft;
        const move = (m: globalThis.PointerEvent) => {
            if (Math.abs(m.clientX - from) > SLIDE) press.current.slid = true;
            if (press.current.slid) row.scrollLeft = left - (m.clientX - from);
        };
        const stop = () => {
            // The click that ends a slide comes first.
            setTimeout(() => { press.current.slid = false; });
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", stop);
            window.removeEventListener("pointercancel", stop);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", stop);
        window.addEventListener("pointercancel", stop);
    }

    // The first tap turns a piece to the front, a tap on that one opens it. The
    // Enter key (detail 0) always opens.
    function onClick(e: MouseEvent, i: number) {
        if (e.detail === 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
        if (press.current.slid) e.preventDefault();
        else if (press.current.open !== i && !hasMouse()) {
            e.preventDefault();
            show(i);
        }
    }

    function onKeyDown(e: KeyboardEvent) {
        const to = { ArrowLeft: open - 1, ArrowRight: open + 1, Home: 0, End: pieces.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        show(to);
        slide.current!.children[to]?.querySelector("a")?.focus({ preventScroll: true });
    }

    const shown = pieces[open]!.product;
    const arrow = "flex size-12 shrink-0 items-center justify-center rounded-full border border-stone transition-colors hover:border-ink disabled:opacity-30 disabled:hover:border-stone";

    return (
        <>
            <div className="relative mt-8 sm:mt-10">
                <span className="rail-bar" aria-hidden="true" />
                <ul ref={slide} className="rail-slide" onPointerDown={onPointerDown} onKeyDown={onKeyDown}>
                    {pieces.map(({ product }, i) => (
                        <li key={product.id} className="rail-piece" data-open={i === open || undefined}>
                            {/* One stop for the Tab key; the arrow keys go along the rail. */}
                            <Link to={`/products/${product.slug}`} tabIndex={i === open ? 0 : -1} draggable={false}
                                aria-label={`${product.name}, ${formatPrice(product.basePrice)}`} onClick={(e) => onClick(e, i)}
                                onPointerEnter={(e) => { if (e.pointerType === "mouse" && !press.current.slid && hasMouse()) turnTo(i, true); }}
                                className="rail-hang">
                                <span className="rail-turn">
                                    <canvas width={672} height={1080} aria-hidden="true" />
                                    <Left product={product} />
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            </div>

            <Container className="mt-4 flex items-center justify-center gap-3 text-center sm:gap-8">
                <button type="button" onClick={() => show(open - 1)} disabled={open === 0} aria-label="Previous piece" className={arrow}><ChevronLeft /></button>
                <div className="w-56 sm:w-80">
                    <p className="flex h-14 items-end justify-center font-serif text-2xl leading-7"><span className="line-clamp-2">{shown.name}</span></p>
                    <p className="mt-1 text-sm">
                        {formatPrice(shown.basePrice)}
                        {shown.compareAtPrice && shown.compareAtPrice > shown.basePrice && (
                            <span className="ml-2 text-muted line-through">{formatPrice(shown.compareAtPrice)}</span>
                        )}
                    </p>
                </div>
                <button type="button" onClick={() => show(open + 1)} disabled={open === pieces.length - 1} aria-label="Next piece" className={arrow}><ChevronRight /></button>
            </Container>
            <div className="mt-5 text-center">
                <ButtonLink to={`/products/${shown.slug}`} variant="secondary">See this piece</ButtonLink>
            </div>
        </>
    );
}

// A small tag on a piece that's almost gone.
function Left({ product }: { product: Product }) {
    const left = product.variants.reduce((sum, v) => sum + Math.max(0, v.stockQuantity), 0);
    if (left > LAST_FEW) return null;
    return <span className="rail-tag rounded-tag bg-ink px-2 py-1 text-[11px] leading-none font-medium whitespace-nowrap text-ivory" aria-hidden="true">Only {left} left</span>;
}

// The hangers while the clothes are on their way.
function Hanger() {
    return (
        <svg viewBox="0 0 200 60" className="block w-full" aria-hidden="true">
            <path d="M100 42V34C100 27 110 27 110 18A10 10 0 1 0 90 18" fill="none" stroke="#8a6427" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M22 50C60 48 84 44 100 40C116 44 140 48 178 50Z" fill="none" stroke="#a67c35" strokeWidth="3" strokeLinejoin="round" />
        </svg>
    );
}

// As tall as the real thing, so nothing below moves when the clothes arrive.
function EmptyRail() {
    return (
        <div className="mt-8 h-[calc(var(--drop)+10.375rem)] sm:mt-10" aria-hidden="true">
            <div className="relative flex justify-center gap-6 overflow-hidden">
                <span className="rail-bar" />
                {Array.from({ length: 7 }, (_, i) => <span key={i} className="relative w-28 shrink-0 opacity-50"><Hanger /></span>)}
            </div>
        </div>
    );
}
