// The landing page (flow 1, step 1).
// Text comes from docs/business.md and docs/brand-book.md.
import { Link } from 'react-router';
import PitchArt from '../PitchArt.jsx';
import { useAuth } from '../auth.jsx';
import { homeFor } from '../components/RequireRole.jsx';

function Landing() {
  const { user } = useAuth();

  return (
    <main className="landing">
      <header className="logo">
        <img src="/logo-icon.svg" alt="" width="56" height="56" />
        <span className="wordmark">
          Fusha<span className="go">Go</span>
        </span>
        <Link className="landing-signin" to={user ? homeFor(user) : '/signin'}>
          {user ? user.name : 'Sign in'}
        </Link>
      </header>

      <section className="hero">
        <div className="hero-text">
          <p className="badge">Beta · Prishtinë · Tetovë</p>
          <h1>Fusha jote, në një klik.</h1>
          <p className="tagline-en">Your pitch, one tap away.</p>
          <p className="pitch">
            Book a 5-a-side football pitch near you in 30 seconds, with no phone
            calls and no lost slots.
          </p>
          <Link className="btn btn-lime cta" to="/find">
            Find a pitch ⚽
          </Link>
          <p className="owner-link">
            Own a pitch venue? <Link to="/owner/signup">Add it to FushaGo, 3 months free</Link>
          </p>
        </div>
        <PitchArt />
      </section>

      <footer className="footer">
        Prishtinë · Prizren · Tetovë · Shkup
      </footer>
    </main>
  );
}

export default Landing;
