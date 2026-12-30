import { useState, useEffect } from "react"
import type { FormEvent } from "react"
import { Navigate } from "react-router-dom"
import AdminPage from "../components/AdminPage"
import { authFetch, failureMessage, getToken } from "../lib/api"
import { bySize } from "../lib/products"
import type { Variant } from "../lib/products"

// At or below this, a size is flagged as running low.
const LOW_STOCK = 3;

type AdminProduct = { id: string; name: string; isActive: boolean; variants: Variant[] };

function AdminStock() {
    const token = getToken();
    const [products, setProducts] = useState<AdminProduct[] | null>(null);
    // Sold or being paid for, but still on the shelf.
    const [setAside, setSetAside] = useState<Record<string, number>>({});
    const [error, setError] = useState<string | null>(null);
    const [editedStock, setEditedStock] = useState<Record<string, string>>({});
    const [rowMessages, setRowMessages] = useState<Record<string, string>>({});
    const [busyId, setBusyId] = useState<string | null>(null);

    useEffect(() => {
        if (!token) return;

        // Every product, including ones switched off, which the shop hides.
        authFetch("/admin/products")
            .then((data) => {
                if (data.products) {
                    setProducts(data.products);
                    setSetAside(data.setAside ?? {});
                } else setError(data.error ?? "Could not load products");
            })
            .catch((err) => setError(failureMessage(err)));
    }, [token]);

    if (!token) return <Navigate to="/admin/login?from=/admin" replace />;
    if (error || !products) return <AdminPage title="Stock" error={error} loading />;

    const say = (id: string, text: string) => setRowMessages((prev) => ({ ...prev, [id]: text }));

    const isEdited = (variant: Variant) => editedStock[variant.id] !== undefined && editedStock[variant.id] !== String(variant.stockQuantity);
    const edited = products.flatMap((product) => product.variants).filter(isEdited);

    // One after the other. Any that can't be saved say so and stay as typed.
    async function saveAll(e: FormEvent) {
        for (const variant of edited) await saveStock(e, variant);
    }

    async function saveStock(e: FormEvent, variant: Variant) {
        e.preventDefault();
        const value = editedStock[variant.id]?.trim();
        if (value === undefined) return;
        // An empty box must never count as 0: that would sell the size out.
        if (!/^\d+$/.test(value)) {
            say(variant.id, "Type how many you have (0 if none).");
            return;
        }

        setBusyId(variant.id);
        say(variant.id, "");

        try {
            const data = await authFetch(`/variants/${variant.id}/stock`, {
                method: "PATCH",
                // seen: if an order has changed it meanwhile, the server says so.
                body: JSON.stringify({ stockQuantity: Number(value), seen: variant.stockQuantity }),
            });

            if (data.variant) {
                setProducts((prev) => prev && prev.map((product) => ({
                    ...product,
                    variants: product.variants.map((v) => (v.id === variant.id ? data.variant : v)),
                })));
            }
            if (data.error || !data.variant) {
                say(variant.id, data.error ?? "Could not save");
                return;
            }
            setEditedStock((prev) => {
                const next = { ...prev };
                delete next[variant.id];
                return next;
            });
            say(variant.id, "Saved");
        } catch (err) {
            say(variant.id, failureMessage(err, "Could not reach the server. Nothing was saved."));
        } finally {
            setBusyId(null);
        }
    }

    const low = products.filter((product) => product.isActive)
        .flatMap((product) => bySize(product.variants).filter((v) => v.stockQuantity <= LOW_STOCK).map((variant) => ({ product, variant })));

    return (
        <AdminPage title="Stock">
            {low.length > 0 && (
                <p className="rounded-box border border-rust/30 bg-rust-soft px-4 py-3">
                    <strong>Running low:</strong>{" "}
                    {low.map(({ product, variant }) => `${product.name} ${variant.size} (${variant.stockQuantity === 0 ? "sold out" : `${variant.stockQuantity} left`})`).join(", ")}
                </p>
            )}

            <p>Type how many are left to sell. {Object.keys(setAside).length > 0 && "Leave out pieces set aside for orders: they're already taken off."}</p>

            <div className="grid grid-cols-1 items-start gap-x-4 md:grid-cols-2">
                {products.map((product) => (
                    <section key={product.id}>
                        <h2>{product.name}</h2>
                        {!product.isActive && <p>Hidden from the shop</p>}
                        {bySize(product.variants).map((variant) => {
                            return (
                                <form key={variant.id} onSubmit={(e) => saveStock(e, variant)} className="border-t border-stone py-2" data-variant={variant.id}>
                                    <div className="flex items-center gap-3">
                                        <label className="flex min-w-0 flex-1 items-center gap-3">
                                            <span className="min-w-0 flex-1">
                                                <strong>{variant.size}</strong>
                                                {variant.stockQuantity <= LOW_STOCK && <span className="text-rust"> {variant.stockQuantity === 0 ? "Sold out" : "Low"}</span>}
                                                <span className="block truncate text-xs text-muted">{variant.color} · SKU {variant.sku}</span>
                                                {setAside[variant.id] && <span className="block text-xs text-plum">{setAside[variant.id]} more set aside for orders</span>}
                                            </span>
                                            <input type="number" inputMode="numeric" min={0} style={{ width: "5.5rem", margin: 0 }}
                                                value={editedStock[variant.id] ?? String(variant.stockQuantity)}
                                                onChange={(e) => {
                                                    const value = e.target.value;
                                                    setEditedStock((prev) => ({ ...prev, [variant.id]: value }));
                                                    say(variant.id, "");
                                                }} />
                                        </label>
                                        <button type="submit" className={isEdited(variant) ? "main" : ""} style={{ margin: 0 }} disabled={busyId !== null || !isEdited(variant)}>Save</button>
                                    </div>
                                    {rowMessages[variant.id] && <p role="status"><strong>{rowMessages[variant.id]}</strong></p>}
                                </form>
                            );
                        })}
                    </section>
                ))}
            </div>

            {edited.length > 1 && (
                <form onSubmit={saveAll} className="savebar">
                    <button type="submit" className="main" disabled={busyId !== null}>{busyId ? "Saving…" : `Save all ${edited.length} changes`}</button>
                </form>
            )}
        </AdminPage>
    );
}

export default AdminStock
