// Line icons drawn to match the thin type. They inherit the text colour.
import type { SVGProps } from "react"

function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.4}
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" width={22} height={22} {...props}>
            {children}
        </svg>
    );
}

export const BagIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></Icon>
);
export const UserIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1.2-3.5 4-5 7-5s5.8 1.5 7 5" /></Icon>
);
export const MenuIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><path d="M4 7h16M4 12h16M4 17h16" /></Icon>
);
export const CloseIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><path d="M6 6l12 12M18 6 6 18" /></Icon>
);
export const ChevronLeft = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><path d="m15 5-7 7 7 7" /></Icon>
);
export const ChevronRight = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><path d="m9 5 7 7-7 7" /></Icon>
);
export const CouponIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4V6Z" /><path d="m9.5 14.5 5-5" /><path d="M9.8 9.8h.01M14.2 14.2h.01" strokeWidth={2} /></Icon>
);
export const TruckIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.5" /><circle cx="17" cy="17.5" r="1.5" /></Icon>
);
export const ReturnIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></Icon>
);
export const LockIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><rect x="5" y="10" width="14" height="10" rx="1" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></Icon>
);
export const ChatIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><path d="M4 5h16v11H9l-5 4V5Z" /></Icon>
);
export const CheckIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><path d="m5 12 5 5 9-10" /></Icon>
);
export const CopyIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4V4h11v1" /></Icon>
);
export const SearchIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5" /></Icon>
);
export const PlayIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon fill="currentColor" stroke="none" {...p}><path d="M8 5.5v13a.6.6 0 0 0 .9.5l10.2-6.5a.6.6 0 0 0 0-1L8.9 5a.6.6 0 0 0-.9.5Z" /></Icon>
);
export const InstagramIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><rect x="3.5" y="3.5" width="17" height="17" rx="4.5" /><circle cx="12" cy="12" r="4" /><circle cx="17" cy="7" r="0.6" fill="currentColor" /></Icon>
);
export const SoundOnIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></Icon>
);
export const SoundOffIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" /><path d="m16 9.5 5 5M21 9.5l-5 5" /></Icon>
);
export const ShareIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><path d="M12 15V4M8 7.5 12 3.5l4 4" /><path d="M6 11.5v8h12v-8" /></Icon>
);
export const ZoomIcon = (p: SVGProps<SVGSVGElement>) => (
    <Icon {...p}><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5M11 8.5v5M8.5 11h5" /></Icon>
);
