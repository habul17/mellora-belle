import { Component } from "react"
import type { ReactNode } from "react"
import { business } from "../lib/business"
import { ErrorState } from "./ui"

// If a page crashes, show a way out instead of a blank white screen. quiet: for
// an extra on the page, which just goes away.
export class ErrorBoundary extends Component<{ children: ReactNode; quiet?: boolean }, { crashed: boolean }> {
    state = { crashed: false };

    static getDerivedStateFromError() {
        return { crashed: true };
    }

    render() {
        if (!this.state.crashed) return this.props.children;
        if (this.props.quiet) return null;
        return <ErrorState message={`This page didn't load properly. Please try again, or call us on ${business.phone}.`} />;
    }
}
