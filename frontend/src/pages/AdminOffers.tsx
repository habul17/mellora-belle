import { useEffect, useState } from "react"
import { Navigate } from "react-router-dom"
import AdminNav from "../components/AdminNav"
import { authFetch, getToken } from "../lib/api"
import type { Offer } from "../lib/offers"

type AdminOffer = Offer & { isActive: boolean };

// The combo offers: how much each takes off, and whether it's on.
function AdminOffers() {
    const token = getToken();
    const [offers, setOffers] = useState<AdminOffer[] | null>(null);
    const [amounts, setAmounts] = useState<Record<string, string>>({});
    const [error, setError] = useState<string | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [message, setMessage] = useState<{ id: string; text: string } | null>(null);

    useEffect(() => {
        if (!token) return;
        authFetch("/admin/offers")
            .then((data) => {
                if (data.offers) setOffers(data.offers);
                else setError(data.error ?? "Could not load the offers");
            })
            .catch(() => setError("Could not reach the server"));
    }, [token]);

    if (!token) return <Navigate to="/admin/login?from=/admin/offers" replace />;
    if (error) return <div className="admin">{error}</div>;
    if (!offers) return <div className="admin">Loading...</div>;

    async function save(offer: AdminOffer, isActive: boolean) {
        setBusyId(offer.id);
        setMessage(null);
        try {
            const data = await authFetch(`/admin/offers/${offer.id}`, {
                method: "PATCH",
                body: JSON.stringify({ discount: Number(amounts[offer.id] ?? offer.discount), isActive }),
            });
            if (!data.offer) {
                setMessage({ id: offer.id, text: data.error ?? "Could not save" });
                return;
            }
            setOffers((prev) => prev && prev.map((o) => (o.id === offer.id ? data.offer : o)));
            setAmounts((prev) => ({ ...prev, [offer.id]: String(data.offer.discount) }));
            setMessage({ id: offer.id, text: data.offer.isActive ? "Saved. It's on in the shop now." : "Saved. It's off." });
        } catch {
            setMessage({ id: offer.id, text: "Could not reach the server. Nothing was saved." });
        } finally {
            setBusyId(null);
        }
    }

    return (
        <main className="admin">
            <AdminNav />
            <h1>Offers</h1>
            <p>An order gets one offer: the biggest one it qualifies for. The saving comes off in the cart by itself, with no code.</p>

            {offers.map((offer) => {
                const amount = amounts[offer.id] ?? String(offer.discount);
                const busy = busyId === offer.id;
                return (
                    <section key={offer.id} data-offer={offer.id} style={{ borderTop: "1px solid #ccc", paddingTop: 8, marginTop: 8 }}>
                        <h2>{offer.name}: {offer.isActive ? "ON" : "off"}</h2>
                        <p>
                            <label>₹ off{" "}
                                <input type="number" min={1} max={5000} value={amount} disabled={busy}
                                    onChange={(e) => setAmounts((prev) => ({ ...prev, [offer.id]: e.target.value }))} />
                            </label>{" "}
                            <button onClick={() => save(offer, offer.isActive)} disabled={busy || amount === String(offer.discount)}>Save amount</button>{" "}
                            <button onClick={() => save(offer, !offer.isActive)} disabled={busy}>{offer.isActive ? "Turn off" : "Turn on"}</button>
                            {message?.id === offer.id && <strong> {message.text}</strong>}
                        </p>
                    </section>
                );
            })}
        </main>
    );
}

export default AdminOffers
