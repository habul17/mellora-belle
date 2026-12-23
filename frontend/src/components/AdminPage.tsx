import type { ReactNode } from "react"
import AdminNav from "./AdminNav"
import { SlowHint, Spinner } from "./ui"
import { usePageTitle } from "../lib/usePageTitle"

// Every admin page: the menu, the title, and what shows while it's loading or
// when it couldn't load.
function AdminPage({ title, error, loading = false, children }:
    { title: string; error?: string | null; loading?: boolean; children?: ReactNode }) {
    usePageTitle(`${title} (admin)`, { missing: true });

    return (
        <main className="admin">
            <AdminNav />
            <h1>{title}</h1>
            {error ? (
                <div role="alert">
                    <p>{error}</p>
                    <p><button onClick={() => window.location.reload()}>Try again</button></p>
                </div>
            ) : loading ? (
                <div className="py-10 text-center"><Spinner /><p className="sr-only">Loading</p><SlowHint /></div>
            ) : children}
        </main>
    );
}

export default AdminPage
