import { Link } from 'react-router';

export default function NotFound() {
  return (
    <div className="card">
      <h1>Page not found</h1>
      <p className="muted">This page doesn't exist.</p>
      <Link className="btn btn-primary" to="/find">Find a pitch</Link>
    </div>
  );
}
