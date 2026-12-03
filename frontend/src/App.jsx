// The pages of the website. Each <Route> links an address to a page.
import { Route, Routes } from 'react-router';
import Header from './components/Header.jsx';
import HomePage from './pages/HomePage.jsx';
import VenuePage from './pages/VenuePage.jsx';
import AdminLoginPage from './pages/AdminLoginPage.jsx';
import AdminSettingsPage from './pages/AdminSettingsPage.jsx';

function App() {
  return (
    <div className="page">
      <Header />
      <Routes>
        {/* fushago.app/  → choose city + date, see venues */}
        <Route path="/" element={<HomePage />} />
        {/* fushago.app/venues/1?date=2026-12-04  → one venue and its free hours */}
        <Route path="/venues/:id" element={<VenuePage />} />
        {/* fushago.app/admin  → admin log in (not linked anywhere, type the address) */}
        <Route path="/admin" element={<AdminLoginPage />} />
        {/* fushago.app/admin/settings  → Claude API key */}
        <Route path="/admin/settings" element={<AdminSettingsPage />} />
        {/* Any other address → back to the start */}
        <Route path="*" element={<HomePage />} />
      </Routes>
    </div>
  );
}

export default App;
