import type { ReactNode } from "react"
import { Container } from "./ui"
import { pageTitleClass, pageTopClass } from "../lib/styles"

// The narrow, centred frame shared by the log in and password reset pages.
function AccountShell({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
    return (
        <>
            <Container width="form" className={pageTopClass}>
                <h1 className={`text-center ${pageTitleClass}`}>{title}</h1>
                {intro && <div className="mt-3 text-center text-muted">{intro}</div>}
                <div className="mt-8 space-y-5">{children}</div>
            </Container>
        </>
    );
}

export default AccountShell
