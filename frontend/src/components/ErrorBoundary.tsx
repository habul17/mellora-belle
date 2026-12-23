import { Component } from "react"
import type { ReactNode } from "react"
import { business } from "../lib/business"
import { ErrorState } from "./ui"

// If a page crashes, show a way out instead of a blank white screen.
export class ErrorBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
    state = { crashed: false };

    static getDerivedStateFromError() {
        return { crashed: true };
    }

    render() {
        if (!this.state.crashed) return this.props.children;
        return <ErrorState message={`This page didn't load properly. Please try again, or call us on ${business.phone}.`} />;
    }
}
