import { useEffect, useRef, useState } from "react"
import { codeClass } from "../lib/styles"
import { CheckIcon, CopyIcon } from "./icons"

// A coupon's code. A tap anywhere on or close around it copies it.
export function CopyCode({ code, className = "" }: { code: string; className?: string }) {
    const text = useRef<HTMLSpanElement>(null);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), 2000);
        return () => clearTimeout(timer);
    }, [copied]);

    async function copy() {
        try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
        } catch {
            // Browsers inside other apps can refuse. The old way works in most, and
            // where it doesn't, the code is left selected.
            window.getSelection()?.selectAllChildren(text.current!);
            setCopied(document.execCommand("copy"));
        }
    }

    return (
        <>
            <button type="button" onClick={copy} aria-label={`Copy code ${code}`}
                className={`relative cursor-pointer transition-colors before:absolute before:-inset-x-2 before:-inset-y-3 hover:border-plum ${codeClass} ${className}`}>
                <span className={`inline-flex items-center gap-1.5 ${copied ? "invisible" : ""}`}>
                    <span ref={text}>{code}</span><CopyIcon width={12} height={12} strokeWidth={1.8} />
                </span>
                {copied && <span className="absolute inset-0 flex items-center justify-center gap-1"><CheckIcon width={12} height={12} strokeWidth={2.2} />Copied</span>}
            </button>
            <span role="status" className="sr-only">{copied ? `${code} copied` : ""}</span>
        </>
    );
}
