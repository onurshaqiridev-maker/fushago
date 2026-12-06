// Small building blocks for loading, error and success messages.

export function Loading({ text = 'Loading…' }) {
  return (
    <p className="loading" role="status">
      <span className="spinner" aria-hidden="true" /> {text}
    </p>
  );
}

export function ErrorMessage({ children }) {
  if (!children) return null;
  return (
    <div className="alert alert-error" role="alert">
      <span aria-hidden="true">⚠️</span> {children}
    </div>
  );
}

export function SuccessMessage({ children }) {
  if (!children) return null;
  return (
    <div className="alert alert-success" role="status">
      <span aria-hidden="true">✅</span> {children}
    </div>
  );
}
