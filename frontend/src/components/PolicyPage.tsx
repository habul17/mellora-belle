import type { ReactNode } from "react"
import { Container } from "./ui"
import { pageTopClass } from "../lib/styles"
import { usePageTitle } from "../lib/usePageTitle"

// The frame for the policy pages: readable line length, and typography
// styles for the plain headings, lists and tables they're written in.
function PolicyPage({ title, children }: { title: string; children: ReactNode }) {
    usePageTitle(title);

    return (
        <>
            <Container width="text" className={pageTopClass}>
                <article className="prose prose-stone max-w-none prose-headings:font-serif prose-headings:font-medium prose-h1:text-4xl prose-h1:leading-tight sm:prose-h1:text-5xl prose-h2:mt-10 prose-h2:text-2xl prose-a:font-normal prose-a:decoration-muted/60 prose-a:underline-offset-4 prose-a:transition-colors hover:prose-a:decoration-ink prose-th:text-left prose-th:font-sans prose-th:text-xs prose-th:font-medium prose-th:tracking-[0.14em] prose-th:uppercase">
                    {children}
                </article>
            </Container>
        </>
    );
}

export default PolicyPage
