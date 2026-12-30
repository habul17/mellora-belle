import { useEffect, useLayoutEffect, useRef, useState } from "react"
import type { ButtonHTMLAttributes, ReactNode } from "react"
import { Link } from "react-router-dom"
import { buttonClass, container, eyebrowClass, linkClass, pageTitleClass } from "../lib/styles"
import { business } from "../lib/business"
import { DOWN_MESSAGE, DOWN_TITLE } from "../lib/api"
import type { ButtonVariant, WIDTHS } from "../lib/styles"

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant };

export function Button({ variant = "primary", className = "", ...props }: ButtonProps) {
    return <button {...props} className={buttonClass(variant, className)} />;
}

export function ButtonLink({ to, variant = "primary", className = "", children }:
    { to: string; variant?: ButtonVariant; className?: string; children: ReactNode }) {
    return <Link to={to} className={buttonClass(variant, className)}>{children}</Link>;
}

// A label, the field itself, and an optional hint under it.
export function Field({ label, hint, children, className = "" }:
    { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
    return (
        <label className={`block ${className}`}>
            <span className="mb-1.5 block text-sm text-ink">{label}</span>
            {children}
            {hint && <span className="mt-1.5 block text-xs text-muted">{hint}</span>}
        </label>
    );
}

const NOTICE_TONES = {
    info: "border-stone bg-sand text-ink",
    success: "border-olive/30 bg-olive-soft text-olive",
    error: "border-rust/30 bg-rust-soft text-rust",
};

export function Notice({ tone = "info", children, className = "" }:
    { tone?: keyof typeof NOTICE_TONES; children: ReactNode; className?: string }) {
    return (
        <div role={tone === "error" ? "alert" : "status"}
            className={`rounded-box border px-4 py-3 text-sm leading-relaxed ${NOTICE_TONES[tone]} ${className}`}>
            {children}
        </div>
    );
}

export function Container({ children, width, className = "" }: { children: ReactNode; width?: keyof typeof WIDTHS; className?: string }) {
    return <div className={`${container(width)} ${className}`}>{children}</div>;
}

// Something over the whole page: mount it to open it. The browser keeps the
// keyboard inside an open dialog, closes it with Esc and hands the focus back
// afterwards.
export function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
    const dialog = useRef<HTMLDialogElement>(null);

    useLayoutEffect(() => {
        const d = dialog.current!;
        d.showModal();
        // The page behind it stays still.
        document.body.style.overflow = "hidden";
        return () => {
            d.close();
            document.body.style.overflow = "";
        };
    }, []);

    return (
        // A tap on the dark area lands on the dialog itself and closes it.
        <dialog ref={dialog} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }}
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
            className="m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0 text-ink backdrop:bg-ink/40">
            {children}
        </dialog>
    );
}

// The heading block at the top of most pages.
export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
    return (
        <header className="mb-8 sm:mb-10">
            {eyebrow && <p className={`${eyebrowClass} mb-3`}>{eyebrow}</p>}
            <h1 className={pageTitleClass}>{title}</h1>
            {children && <div className="mt-3 max-w-2xl text-muted">{children}</div>}
        </header>
    );
}

export function Skeleton({ className = "" }: { className?: string }) {
    return <div aria-hidden="true" className={`animate-pulse rounded-box bg-stone/60 ${className}`} />;
}

export function Spinner({ className = "" }: { className?: string }) {
    return (
        <span aria-hidden="true"
            className={`inline-block size-5 animate-spin rounded-full border-2 border-stone border-t-ink ${className}`} />
    );
}

// The free server sleeps when nobody has visited for a while, and the first
// request can take up to a minute. Say so, rather than look broken.
export function SlowHint({ after = 4000 }: { after?: number }) {
    const [show, setShow] = useState(false);

    useEffect(() => {
        const timer = setTimeout(() => setShow(true), after);
        return () => clearTimeout(timer);
    }, [after]);

    if (!show) return null;
    return (
        <p className="mt-6 text-center text-sm text-muted">
            Still loading. The shop can take up to a minute to wake up the first time, thanks for waiting.
        </p>
    );
}

// Loading for pages whose shape isn't worth a skeleton (orders, account).
export function PageLoading() {
    return (
        <Container className="py-24 text-center">
            <Spinner />
            <p className="sr-only">Loading</p>
            <SlowHint />
        </Container>
    );
}

// A calm, centred message: empty cart, no orders, not found, errors.
export function EmptyState({ title, icon, children, action }:
    { title: string; icon?: ReactNode; children?: ReactNode; action?: ReactNode }) {
    return (
        <Container className="flex flex-col items-center py-16 text-center sm:py-24">
            {icon && <div className="mb-5 text-muted">{icon}</div>}
            <h1 className={pageTitleClass}>{title}</h1>
            {children && <div className="mt-3 max-w-md text-muted">{children}</div>}
            {action && <div className="mt-8">{action}</div>}
        </Container>
    );
}

export function ErrorState({ message }: { message: string }) {
    const down = message === DOWN_MESSAGE;

    return (
        <EmptyState title={down ? DOWN_TITLE : "Something went wrong"}
            action={<Button variant="secondary" onClick={() => window.location.reload()}>Try again</Button>}>
            <p>{message}</p>
            {/* The shop can still sell: someone ready to buy has a way to. */}
            {down && (
                <p className="mt-4">
                    Want something now? Message us on{" "}
                    <a href={business.instagram.url} target="_blank" rel="noopener noreferrer" className={linkClass}>Instagram</a>
                    {" "}or call <a href={business.phoneHref} className={`whitespace-nowrap ${linkClass}`}>{business.phone}</a>.
                </p>
            )}
        </EmptyState>
    );
}
