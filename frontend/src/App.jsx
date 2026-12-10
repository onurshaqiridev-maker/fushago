// All the pages (routes) of the website, and who may open them.
import { Route, Routes } from 'react-router';
import Layout from './components/Layout.jsx';
import RequireRole from './components/RequireRole.jsx';
import Landing from './pages/Landing.jsx';
import FindPitch from './pages/FindPitch.jsx';
import VenuePage from './pages/VenuePage.jsx';
import SignIn from './pages/SignIn.jsx';
import SignUp from './pages/SignUp.jsx';
import VerifyEmail from './pages/VerifyEmail.jsx';
import BookSummary from './pages/BookSummary.jsx';
import BookingDone from './pages/BookingDone.jsx';
import MyBookings from './pages/MyBookings.jsx';
import ManageBookings from './pages/ManageBookings.jsx';
import NotFound from './pages/NotFound.jsx';
import AdminSettings from './pages/AdminSettings.jsx';
import AdminVenues from './pages/AdminVenues.jsx';
import OwnerVenues from './pages/OwnerVenues.jsx';
import OwnerVenue from './pages/OwnerVenue.jsx';

const STAFF_ROLES = ['OWNER', 'STAFF', 'ADMIN'];

function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />

      <Route element={<Layout />}>
        {/* Public: visitors may browse (rules-and-flows.md, "Visitor") */}
        <Route path="/find" element={<FindPitch />} />
        <Route path="/venues/:venueId" element={<VenuePage />} />
        <Route path="/signin" element={<SignIn />} />
        <Route path="/signup" element={<SignUp />} />
        <Route path="/owner/signup" element={<SignUp owner />} />
        <Route path="/verify-email" element={<VerifyEmail />} />

        {/* Players only */}
        <Route path="/book" element={<RequireRole roles={['PLAYER']}><BookSummary /></RequireRole>} />
        <Route path="/bookings/:bookingId" element={<RequireRole roles={['PLAYER']}><BookingDone /></RequireRole>} />
        <Route path="/my-bookings" element={<RequireRole roles={['PLAYER']}><MyBookings /></RequireRole>} />

        {/* Owners, staff and admins */}
        <Route path="/manage/bookings" element={<RequireRole roles={STAFF_ROLES}><ManageBookings /></RequireRole>} />

        {/* Owners only: set up venues (flow 3) */}
        <Route path="/owner/venues" element={<RequireRole roles={['OWNER']}><OwnerVenues /></RequireRole>} />
        <Route path="/owner/venues/:venueId" element={<RequireRole roles={['OWNER']}><OwnerVenue /></RequireRole>} />

        {/* Admins only: Settings (Claude API key). Not signed in → sign-in page first. */}
        <Route path="/admin" element={<RequireRole roles={['ADMIN']}><AdminSettings /></RequireRole>} />
        <Route path="/admin/venues" element={<RequireRole roles={['ADMIN']}><AdminVenues /></RequireRole>} />

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

export default App;
