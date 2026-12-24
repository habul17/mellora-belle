import { useState, useEffect } from "react"
import type { FormEvent } from "react"
import { Navigate } from "react-router-dom"
import { authFetch, failureMessage, getToken } from "../lib/api"
import { onlyDigits } from "../lib/typed"
import AdminPage from "../components/AdminPage"

type Setup = { secret: string; qrCodeImage: string };

// Two-factor login for the admin: a code from an authenticator app on the
// owner's phone, asked for after the password.
function AdminSecurity() {
    const token = getToken();
    const [enabled, setEnabled] = useState<boolean | null>(null);
    const [setup, setSetup] = useState<Setup | null>(null);
    const [code, setCode] = useState("");
    const [asking, setAsking] = useState(false);
    const [password, setPassword] = useState("");
    const [message, setMessage] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [alertMessage, setAlertMessage] = useState("");
    const [alertBusy, setAlertBusy] = useState(false);

    useEffect(() => {
        if (!token) return;
        authFetch("/admin/2fa")
            .then((data) => {
                if (typeof data.enabled === "boolean") setEnabled(data.enabled);
                else setError(data.error ?? "Could not load");
            })
            .catch((err) => setError(failureMessage(err)));
    }, [token]);

    if (!token) return <Navigate to="/admin/login?from=/admin/security" replace />;
    if (error || enabled === null) return <AdminPage title="Security" error={error} loading />;

    async function start(e: FormEvent) {
        e.preventDefault();
        setBusy(true);
        setMessage("");
        try {
            const data = await authFetch("/admin/2fa/setup", { method: "POST", body: JSON.stringify({ password, code: code || undefined }) });
            if (data.qrCodeImage) {
                setSetup(data);
                setCode("");
                setPassword("");
                setAsking(false);
            } else {
                setMessage(data.error ?? "Something went wrong");
            }
        } catch {
            setMessage("Could not reach the server");
        } finally {
            setBusy(false);
        }
    }

    async function confirm(e: FormEvent) {
        e.preventDefault();
        setBusy(true);
        setMessage("");
        try {
            const data = await authFetch("/admin/2fa/confirm", { method: "POST", body: JSON.stringify({ code }) });
            if (data.enabled) {
                setEnabled(true);
                setSetup(null);
                setMessage("Done. From your next login, you'll be asked for a code from the app after your password.");
            } else {
                setMessage(data.error ?? "Something went wrong");
            }
        } catch {
            setMessage("Could not reach the server");
        } finally {
            setBusy(false);
        }
    }

    async function testAlert() {
        setAlertBusy(true);
        setAlertMessage("");
        try {
            const data = await authFetch("/admin/test-alert", { method: "POST" });
            setAlertMessage(data.message ?? data.error ?? "Something went wrong");
        } catch {
            setAlertMessage("Could not reach the server");
        } finally {
            setAlertBusy(false);
        }
    }

    return (
        <AdminPage title="Security">

            <h2>Two-factor login</h2>
            {enabled ? (
                <p><strong>On.</strong> Logging in to the admin needs your password and a code from the authenticator app on your phone.</p>
            ) : (
                <p>
                    <strong>Off.</strong> Anyone who learns your password can open the admin, see customers'
                    details and change orders. Turning this on takes two minutes.
                </p>
            )}

            {!setup && !asking && (
                <p>
                    <button className={enabled ? "" : "main"} onClick={() => { setAsking(true); setCode(""); setMessage(""); }}>
                        {enabled ? "Move it to a new phone" : "Turn on two-factor login"}
                    </button>
                </p>
            )}

            {asking && (
                <form onSubmit={start}>
                    <p>First, to be sure it's you:</p>
                    <p>
                        <label>Password{" "}
                            <input type="password" autoComplete="current-password" required value={password}
                                onChange={(e) => setPassword(e.target.value)} />
                        </label>
                    </p>
                    {enabled && (
                        <p>
                            <label>Code from the app on your current phone{" "}
                                <input inputMode="numeric" autoComplete="one-time-code" required value={code} style={{ width: "8rem" }}
                                    onChange={(e) => setCode(onlyDigits(e.target.value, 6))} />
                            </label>
                        </p>
                    )}
                    <p>
                        <button type="submit" className="main" disabled={busy || !password || (enabled && code.length !== 6)}>Continue</button>
                        <button type="button" onClick={() => { setAsking(false); setPassword(""); setMessage(""); }} disabled={busy}>Cancel</button>
                    </p>
                </form>
            )}

            {setup && (
                <form onSubmit={confirm}>
                    <p>1. On your phone, install <strong>Google Authenticator</strong> or <strong>Microsoft Authenticator</strong>.</p>
                    <p>2. In the app, add an account and scan this code:</p>
                    <p><img src={setup.qrCodeImage} alt="QR code to scan with the authenticator app" width={200} height={200} /></p>
                    <p>Can't scan it? Choose "enter a setup key" in the app and type: <code>{setup.secret}</code></p>
                    <p>
                        3. Type the 6-digit code the app now shows:{" "}
                        <input inputMode="numeric" autoComplete="one-time-code" value={code} style={{ width: "8rem" }}
                            onChange={(e) => setCode(onlyDigits(e.target.value, 6))} />
                        <button type="submit" className="main" disabled={busy || code.length !== 6}>Confirm</button>
                        <button type="button" onClick={() => { setSetup(null); setMessage(""); }} disabled={busy}>Cancel</button>
                    </p>
                    {enabled && <p>Your old phone keeps working until you confirm the new one.</p>}
                </form>
            )}

            {message && <p><strong>{message}</strong></p>}

            <h2>Lost your phone?</h2>
            <p>
                Ask your developer to switch two-factor login off for your account (they run
                {" "}<code>backend/scripts/reset-admin-2fa.ts</code>). Then log in with your password and set it up
                again here on the new phone.
            </p>

            <h2>Error alerts</h2>
            <p>
                When something on the site breaks, or an order needs you (a refund owed, a parcel Shiprocket
                couldn't book, an order email that didn't send), Sentry emails the shop's Gmail.
            </p>
            <p>
                <button onClick={testAlert} disabled={alertBusy}>Send a test alert</button>
            </p>
            {alertMessage && <p><strong>{alertMessage}</strong></p>}
        </AdminPage>
    );
}

export default AdminSecurity
