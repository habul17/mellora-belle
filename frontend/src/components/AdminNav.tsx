import { NavLink } from "react-router-dom"

// The daily job first.
const LINKS = [
    { to: "/admin/orders", label: "Orders" },
    { to: "/admin", label: "Stock" },
    { to: "/admin/products", label: "Products" },
    { to: "/admin/offers", label: "Offers" },
    { to: "/admin/reels", label: "Reels" },
    { to: "/admin/security", label: "Security" },
];

// The admin pages' own menu. All six fit across a phone, on two rows.
function AdminNav() {
    return (
        <div className="mb-6 grid grid-cols-3 gap-px overflow-hidden rounded-card border border-stone bg-stone sm:grid-cols-6">
            {LINKS.map((link) => (
                <NavLink key={link.to} to={link.to} end style={({ isActive }) => (isActive ? { fontWeight: 600 } : undefined)}
                    className={({ isActive }) => `flex h-11 items-center justify-center text-ink -outline-offset-2 no-underline ${isActive ? "bg-plum-soft text-plum" : "bg-white hover:bg-sand"}`}>
                    {link.label}
                </NavLink>
            ))}
        </div>
    );
}

export default AdminNav
