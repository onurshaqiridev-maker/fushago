// Top bar on every page: logo (links home) + language switch.
import { Link } from 'react-router';
import { useLanguage } from '../i18n.jsx';

function Header() {
  const { t, toggle } = useLanguage();

  return (
    <header className="header">
      <Link to="/" className="logo">
        <img src="/logo-icon.svg" alt="" width="44" height="44" />
        <span className="wordmark">
          Fusha<span className="go">Go</span>
        </span>
      </Link>
      <button type="button" className="lang-switch" onClick={toggle} aria-label={t('switchLabel')}>
        {t('switchTo')}
      </button>
    </header>
  );
}

export default Header;
