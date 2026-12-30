import { useEffect, useRef, useState } from "react"
import type { CSSProperties } from "react"

// Where each firework is, how far it reaches, its lines, and when it opens.
const FIREWORKS = [
    { x: 44, y: 60, reach: 38, lines: 16, wait: 0 },
    { x: 319, y: 48, reach: 40, lines: 18, wait: 250 },
    { x: 100, y: 18, reach: 14, lines: 10, wait: 500 },
];

function Firework({ x, y, reach, lines, wait }: (typeof FIREWORKS)[number]) {
    return Array.from({ length: lines }, (_, i) => {
        const angle = (i / lines) * 2 * Math.PI;
        const end = reach * (i % 2 ? 0.66 : 1);
        const at = (distance: number) => ({ x: x + Math.cos(angle) * distance, y: y + Math.sin(angle) * distance });
        const from = at(reach * 0.24), to = at(end), spark = at(end + 4);
        return (
            <g key={i} style={{ "--wait": `${wait}ms` } as CSSProperties}>
                <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} pathLength={1} />
                <circle cx={spark.x} cy={spark.y} r={i % 2 ? 0.8 : 1.3} />
            </g>
        );
    });
}

// Around the first words of the home page: where, how big, and when.
const SKY = [
    { place: "-left-7 -top-5 w-24 xl:left-[4%] xl:top-20 xl:w-56", lines: 18, wait: 300 },
    { place: "-right-7 -top-5 w-24 xl:right-[7%] xl:top-6 xl:w-48", lines: 16, wait: 800 },
    { place: "-right-6 top-64 w-20 max-[374px]:hidden sm:right-[12%] sm:w-24 xl:right-[2%] xl:top-56 xl:w-36", lines: 18, wait: 1300 },
    { place: "-left-1 top-[16.5rem] w-14 max-[374px]:hidden sm:left-[14%] sm:w-20 xl:left-[21%] xl:top-3 xl:w-24", lines: 12, wait: 1700 },
];

// The night sky behind the top of the home page. It ends partway down the big
// photos, so they rise out of it.
export function NewYearSky() {
    return (
        <div data-sky data-seen="true" aria-hidden="true" className="fireworks pointer-events-none absolute inset-x-0 top-0 bottom-40 -z-10 overflow-hidden bg-plum-dark sm:bottom-48">
            {SKY.map(({ place, lines, wait }) => (
                <svg key={wait} viewBox="0 0 100 100" className={`absolute ${place}`}>
                    <Firework x={50} y={50} reach={43} lines={lines} wait={wait} />
                </svg>
            ))}
        </div>
    );
}

// A gold 2027 with fireworks that open once, when it's scrolled into view.
export function NewYear() {
    const drawing = useRef<SVGSVGElement>(null);
    const [seen, setSeen] = useState(false);

    useEffect(() => {
        const watcher = new IntersectionObserver(([entry]) => {
            if (!entry.isIntersecting) return;
            setSeen(true);
            watcher.disconnect();
        }, { threshold: 0.9 });
        watcher.observe(drawing.current!);
        return () => watcher.disconnect();
    }, []);

    return (
        <svg ref={drawing} data-new-year data-seen={seen} viewBox="0 0 364 112" aria-hidden="true"
            className="fireworks mx-auto mb-7 w-full max-w-[19rem] sm:max-w-[27rem]">
            <defs>
                <linearGradient id="new-year-gold" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0.2" stopColor="#f0d197" />
                    <stop offset="0.85" stopColor="#c99a4b" />
                </linearGradient>
            </defs>
            {FIREWORKS.map((firework) => <Firework key={firework.x} {...firework} />)}
            <text x="182" y="111" textAnchor="middle" fill="url(#new-year-gold)" className="font-serif text-[92px] font-medium lining-nums">2027</text>
        </svg>
    );
}
