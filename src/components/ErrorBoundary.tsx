import { Component, type ReactNode } from "react";
import { IconBadge } from "./Icon";

/** Shows a friendly message instead of a blank page if a page crashes. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("[ChessMove] page crashed:", error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="center-page">
          <div className="card result-card">
            <IconBadge name="warning" tone="red" size={56} />
            <h2>This page stopped working</h2>
            <p className="small">Reload the page to try again. If it keeps happening, go back to the home page.</p>
            <p className="muted tiny">Error: {this.state.error.message}</p>
            <button className="btn primary" onClick={() => (window.location.href = "/")}>
              Go to the home page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
