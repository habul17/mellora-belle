import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import type { ReactNode } from "react"
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom"
import { getToken, isAdmin, logOut, authFetchQuiet } from "../lib/api"
import { getGuestCart } from "../lib/guestCart"
import { noteCount, onCartChange } from "../lib/cartCount"
import { capsLinkClass, containerClass } from "../lib/styles"
import { shipping } from "../lib/business"
import { BagIcon, CloseIcon, MenuIcon, UserIcon } from "./icons"
import { Logo } from "./Logo"

const guestCartCount = () => getGuestCart().reduce((sum, item) => sum + item.quantity, 0);

// Guests: counted from the browser. Logged in: asked from the server, again
// whenever something announces a cart change.
function useCartCount(loggedIn: boolean) {
    const guestCount = useSyncExternalStore(onCartChange, guestCartCount);
    const [serverCount, setServerCount] = useState<number | null>(null);

    useEffect(() => {
        if (!loggedIn) return;
        let live = true;

        const load = () => authFetchQuiet("/cart")
            .then((data) => {
                if (live && data?.cart) {
                    setServerCount(data.cart.items.reduce((sum: number, item: { quantity: number }) => sum + item.quantity, 0));
                }
            })
            .catch(() => { /* the count just stays as it was */ });

        load();
        const stop = onCartChange(load);
        return () => { live = false; stop(); };
    }, [loggedIn]);

    return loggedIn ? serverCount ?? 0 : guestCount;
}

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `py-3 text-[13px] uppercase tracking-[0.14em] transition-colors hover:text-plum ${isActive ? "text-plum" : ""}`;

function Header() {
    // Re-renders the header on every page change, so it picks up a login or
    // logout that just happened.
    const location = useLocation();
    const navigate = useNavigate();
    const loggedIn = getToken() !== null;
    const admin = loggedIn && isAdmin();
    const onAdminPage = location.pathname.startsWith("/admin");
    const count = useCartCount(loggedIn);
    useEffect(() => noteCount(count), [count]);
    const [menuOpen, setMenuOpen] = useState(false);
    const [menuKey, setMenuKey] = useState(location.key);

    // Close the mobile menu once a link in it has been followed.
    if (menuKey !== location.key) {
        setMenuKey(location.key);
        setMenuOpen(false);
    }

    async function handleLogOut() {
        setMenuOpen(false);
        await logOut();
        navigate("/");
    }

    return (
        <>
            {!onAdminPage && (
                <aside aria-label="Offer" className="bg-ink px-4 py-2 text-center text-[11px] tracking-[0.14em] text-ivory uppercase">
                    Free shipping across India on {shipping.freeFromItems}+ items
                </aside>
            )}

            <header className="sticky top-0 z-40 border-b border-stone bg-ivory/95 backdrop-blur">
                <div className={`${containerClass} grid h-16 grid-cols-[1fr_auto_1fr] items-center sm:h-20`}>
                    <div className="flex items-center gap-8">
                        <button type="button" className="-ml-3 flex size-11 items-center justify-center lg:hidden" aria-label="Open menu"
                            aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
                            <MenuIcon />
                        </button>
                        <nav aria-label="Shop" className="hidden items-center gap-8 lg:flex">
                            <NavLink to="/shop" className={navLinkClass}>Shop</NavLink>
                            <NavLink to="/contact" className={navLinkClass}>Contact</NavLink>
                        </nav>
                    </div>

                    <Link to="/"><Logo /></Link>

                    <div className="flex items-center justify-end lg:gap-4">
                        <nav aria-label="Account" className="hidden items-center gap-6 lg:flex">
                            {loggedIn ? (
                                <>
                                    {admin && <NavLink to="/admin/orders" className={navLinkClass}>Admin</NavLink>}
                                    <NavLink to="/orders" className={navLinkClass}>My orders</NavLink>
                                    <button type="button" onClick={handleLogOut} className={navLinkClass({ isActive: false })}>
                                        Log out
                                    </button>
                                </>
                            ) : (
                                <NavLink to="/login" className={navLinkClass}>Log in</NavLink>
                            )}
                        </nav>
                        <Link to={admin ? "/admin/orders" : loggedIn ? "/orders" : "/login"} className="flex size-11 max-[380px]:w-10 items-center justify-center lg:hidden"
                            aria-label={admin ? "Admin" : loggedIn ? "My orders" : "Log in"}>
                            <UserIcon />
                        </Link>
                        <Link to="/cart" className="relative -mr-3 flex size-11 max-[380px]:w-10 items-center justify-center" aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}>
                            <BagIcon />
                            {count > 0 && (
                                <span className="absolute top-1 right-0.5 flex size-[18px] items-center justify-center rounded-full bg-plum text-[10px] font-medium text-ivory">
                                    {count > 99 ? "99+" : count}
                                </span>
                            )}
                        </Link>
                    </div>
                </div>
            </header>

            {menuOpen && (
                <MenuDialog onClose={() => setMenuOpen(false)}>
                    <nav className="absolute inset-y-0 left-0 flex w-[82%] max-w-xs flex-col bg-ivory px-6 py-5 shadow-xl">
                        <div className="mb-8 flex items-center justify-between">
                            <Logo size="menu" />
                            <button type="button" className="-mr-3 flex size-11 items-center justify-center" aria-label="Close menu" onClick={() => setMenuOpen(false)}>
                                <CloseIcon />
                            </button>
                        </div>
                        <div className="flex flex-col font-serif text-2xl [&>a]:py-2.5">
                            <Link to="/">Home</Link>
                            <Link to="/shop">Shop all</Link>
                            <Link to="/cart">Cart{count > 0 && ` (${count})`}</Link>
                            {loggedIn && <Link to="/orders">My orders</Link>}
                            {admin && <Link to="/admin/orders">Admin</Link>}
                            <Link to="/contact">Contact</Link>
                        </div>
                        <div className="mt-auto border-t border-stone pt-3">
                            {loggedIn
                                ? <button type="button" onClick={handleLogOut} className={capsLinkClass}>Log out</button>
                                : <Link to="/login" className={capsLinkClass}>Log in</Link>}
                        </div>
                    </nav>
                </MenuDialog>
            )}
        </>
    );
}

// The phone menu over the page. The browser keeps the keyboard inside an open
// dialog, closes it with Esc and hands the focus back afterwards.
function MenuDialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
    const dialog = useRef<HTMLDialogElement>(null);

    useLayoutEffect(() => {
        const d = dialog.current!;
        d.showModal();
        // The page behind the menu stays still.
        document.body.style.overflow = "hidden";
        return () => {
            d.close();
            document.body.style.overflow = "";
        };
    }, []);

    // A tablet turned sideways shows the full header instead.
    useEffect(() => {
        const wide = window.matchMedia("(min-width: 1024px)");
        wide.addEventListener("change", onClose);
        return () => wide.removeEventListener("change", onClose);
    });

    return (
        // A tap on the dark area lands on the dialog itself and closes it.
        <dialog ref={dialog} aria-label="Menu" onCancel={(e) => { e.preventDefault(); onClose(); }}
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
            className="m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0 text-ink backdrop:bg-ink/40">
            {children}
        </dialog>
    );
}

export default Header
