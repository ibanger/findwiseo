import { Component } from 'react';

// Catches rendering errors on a page so the header and footer stay usable.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    // Log for debugging. Do not display internal details to the user.
    console.error('Page error:', error, info?.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <section className="section" role="alert">
          <div className="container stack">
            <h1>Something went wrong</h1>
            <p>This page could not be shown. Try reloading, or go back to the home page.</p>
            <div className="row">
              <button className="btn" onClick={() => window.location.reload()}>Reload</button>
              <a className="btn btn--ghost" href="/">Home</a>
            </div>
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}
