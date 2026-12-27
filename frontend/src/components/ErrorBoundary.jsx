// Catches a page that can't be shown (for example: the internet stopped while its
// code was downloading) and shows a message instead of an empty white screen.
// React only supports this with a class component.
import { Component } from 'react';

export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="card">
        <h1>This page didn't load</h1>
        <p>Check your internet connection and try again.</p>
        <button type="button" className="btn btn-primary btn-block" onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  }
}
