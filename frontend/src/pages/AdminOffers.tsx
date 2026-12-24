import { useEffect, useState } from "react"
import { Navigate } from "react-router-dom"
import AdminPage from "../components/AdminPage"
import { authFetch, failureMessage, getToken } from "../lib/api"
import { possibleOffers } from "../lib/offers"
import type { Offer } from "../lib/offers"
import { useProducts } from "../lib/useProducts"

type AdminOffer = Offer & { isActive: boolean };

// The combo offers: how much each takes off, and whether it's on.
function AdminOffers() {
    const token = getToken();
    const [offers, setOffers] = useState<AdminOffer[] | null>(null);
    const [amounts, setAmounts] = useState<Record<string, string>>({});
    const [error, setError] = useState<string | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [message, setMessage] = useState<{ id: string; text: string } | null>(null);

    const { products } = useProducts();

    useEffect(() => {
        if (!token) return;
        authFetch("/admin/offers")
            .then((data) => {
                if (data.offers) setOffers(data.offers);
                else setError(data.error ?? "Could not load the offers");
            })
            .catch((err) => setError(failureMessage(err)));
    }, [token]);

    if (!token) return <Navigate to="/admin/login?from=/admin/offers" replace />;
    if (error || !offers) return <AdminPage title="Offers" error={error} loading />;

    async function save(offer: AdminOffer, isActive: boolean) {
        setBusyId(offer.id);
        setMessage(null);
        try {
            // Turning it off always works, whatever is in the box.
            const typed = isActive || !offer.isActive ? amounts[offer.id] : undefined;
            const data = await authFetch(`/admin/offers/${offer.id}`, {
                method: "PATCH",
                body: JSON.stringify({ discount: Number(typed ?? offer.discount), isActive }),
            });
            if (!data.offer) {
                setMessage({ id: offer.id, text: data.error ?? "Could not save" });
                return;
            }
            setOffers((prev) => prev && prev.map((o) => (o.id === offer.id ? data.offer : o)));
            setAmounts((prev) => ({ ...prev, [offer.id]: String(data.offer.discount) }));
            setMessage({ id: offer.id, text: data.offer.isActive ? "Saved. It's on in the shop now." : "Saved. It's off." });
        } catch (err) {
            setMessage({ id: offer.id, text: failureMessage(err, "Could not reach the server. Nothing was saved.") });
        } finally {
            setBusyId(null);
        }
    }

    return (
        <AdminPage title="Offers">
            <p>An order gets one offer: the biggest one it qualifies for. The saving comes off in the cart by itself, with no code.</p>

            {offers.map((offer) => {
                const amount = amounts[offer.id] ?? String(offer.discount);
                const busy = busyId === offer.id;
                return (
                    <section key={offer.id} data-offer={offer.id}>
                        <h2>
                            {offer.name}{" "}
                            <span className={`ml-1 inline-block px-2 text-sm ${offer.isActive ? "bg-olive-soft text-olive" : "bg-sand text-muted"}`}>{offer.isActive ? "ON" : "OFF"}</span>
                        </h2>
                        <p>
                            <label>₹ off{" "}
                                <input type="number" inputMode="numeric" min={1} max={5000} value={amount} disabled={busy} style={{ width: "6rem" }}
                                    onChange={(e) => setAmounts((prev) => ({ ...prev, [offer.id]: e.target.value }))} />
                            </label>{" "}
                            {amount !== String(offer.discount) && <button onClick={() => save(offer, offer.isActive)} disabled={busy}>Save amount</button>}{" "}
                            <button className={offer.isActive ? "" : "main"} onClick={() => save(offer, !offer.isActive)} disabled={busy}>{offer.isActive ? "Turn off" : "Turn on"}</button>
                            {message?.id === offer.id && <strong> {message.text}</strong>}
                        </p>
                        {products && possibleOffers([offer], products).length === 0 && (
                            <p className="text-sm text-rust">
                                It needs products on sale in {offer.minCategories} categories. The shop has{" "}
                                {new Set(products.map((p) => p.categoryId)).size} now, so customers won't see it yet.
                            </p>
                        )}
                    </section>
                );
            })}
        </AdminPage>
    );
}

export default AdminOffers
