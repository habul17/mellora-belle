import { useEffect, useState } from "react"
import { Navigate } from "react-router-dom"
import AdminPage from "../components/AdminPage"
import { authFetch, failureMessage, getToken } from "../lib/api"
import { openCategories, possibleOffers } from "../lib/offers"
import type { Offer } from "../lib/offers"
import { useProducts } from "../lib/useProducts"

type AdminOffer = Offer & { isActive: boolean };

// The combo offers: the code, how much it takes off, and whether it's on.
function AdminOffers() {
    const token = getToken();
    const [offers, setOffers] = useState<AdminOffer[] | null>(null);
    const [typed, setTyped] = useState<Record<string, { code: string; amount: string }>>({});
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
            // Turning it off always works, whatever is in the boxes.
            const boxes = isActive || !offer.isActive ? typed[offer.id] : undefined;
            const data = await authFetch(`/admin/offers/${offer.id}`, {
                method: "PATCH",
                body: JSON.stringify({ code: boxes?.code ?? offer.code, discount: Number(boxes?.amount ?? offer.discount), isActive }),
            });
            if (!data.offer) {
                setMessage({ id: offer.id, text: data.error ?? "Could not save" });
                return;
            }
            setOffers((prev) => prev && prev.map((o) => (o.id === offer.id ? data.offer : o)));
            setTyped((prev) => ({ ...prev, [offer.id]: { code: data.offer.code, amount: String(data.offer.discount) } }));
            setMessage({ id: offer.id, text: data.offer.isActive ? "Saved. It's on in the shop now." : "Saved. It's off." });
        } catch (err) {
            setMessage({ id: offer.id, text: failureMessage(err, "Could not reach the server. Nothing was saved.") });
        } finally {
            setBusyId(null);
        }
    }

    return (
        <AdminPage title="Offers">
            <p>An order gets one offer: the biggest one it qualifies for. Customers see it as a coupon that applies by itself in the cart. They can also type its code, so you can put the code in ads.</p>

            {offers.map((offer) => {
                const { code, amount } = typed[offer.id] ?? { code: offer.code, amount: String(offer.discount) };
                const type = (change: Partial<{ code: string; amount: string }>) => setTyped((prev) => ({ ...prev, [offer.id]: { code, amount, ...change } }));
                const busy = busyId === offer.id;
                return (
                    <section key={offer.id} data-offer={offer.id}>
                        <h2>
                            {offer.name}{" "}
                            <span className={`ml-1 inline-block rounded-tag px-2 text-sm ${offer.isActive ? "bg-olive-soft text-olive" : "bg-sand text-muted"}`}>{offer.isActive ? "ON" : "OFF"}</span>
                        </h2>
                        <p>
                            <label className="inline-block whitespace-nowrap">Code{" "}
                                <input value={code} maxLength={15} autoCapitalize="characters" autoComplete="off" spellCheck={false} disabled={busy} style={{ width: "11rem" }}
                                    onChange={(e) => type({ code: e.target.value.toUpperCase() })} />
                            </label>{" "}
                            <label className="inline-block whitespace-nowrap">₹ off{" "}
                                <input type="number" inputMode="numeric" min={1} max={5000} value={amount} disabled={busy} style={{ width: "6rem" }}
                                    onChange={(e) => type({ amount: e.target.value })} />
                            </label>{" "}
                            {(amount !== String(offer.discount) || code !== offer.code) && <button onClick={() => save(offer, offer.isActive)} disabled={busy}>Save changes</button>}{" "}
                            <button className={offer.isActive ? "" : "main"} onClick={() => save(offer, !offer.isActive)} disabled={busy}>{offer.isActive ? "Turn off" : "Turn on"}</button>
                            {message?.id === offer.id && <strong> {message.text}</strong>}
                        </p>
                        {products && possibleOffers([offer], products).length === 0 && (
                            <p className="text-sm text-rust">
                                It needs products in stock in {offer.minCategories} categories. The shop has{" "}
                                {openCategories(products).length} now, so customers won't see it yet.
                            </p>
                        )}
                    </section>
                );
            })}
        </AdminPage>
    );
}

export default AdminOffers
