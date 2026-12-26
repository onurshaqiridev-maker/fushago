// All the pages (routes) of the website, and who may open them.
import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import Layout from './components/Layout.jsx';
import RequireRole from './components/RequireRole.jsx';
import { BookingsSkeleton, FindSkeleton, FormSkeleton, SummarySkeleton, TimelineSkeleton, VenueSkeleton } from './components/Skeleton.jsx';
import Landing from './pages/Landing.jsx';

// Lazy loading: the code of these pages is downloaded only when somebody opens them,
// so the first screen is fast. (Landing is not lazy, because it IS the first screen.)
const FindPitch = lazy(() => import('./pages/FindPitch.jsx'));
const VenuePage = lazy(() => import('./pages/VenuePage.jsx'));
const SignIn = lazy(() => import('./pages/SignIn.jsx'));
const SignUp = lazy(() => import('./pages/SignUp.jsx'));
const VerifyEmail = lazy(() => import('./pages/VerifyEmail.jsx'));
const BookSummary = lazy(() => import('./pages/BookSummary.jsx'));
const BookingDone = lazy(() => import('./pages/BookingDone.jsx'));
const MyBookings = lazy(() => import('./pages/MyBookings.jsx'));
const ManageBookings = lazy(() => import('./pages/ManageBookings.jsx'));
const NotFound = lazy(() => import('./pages/NotFound.jsx'));
const AdminSettings = lazy(() => import('./pages/AdminSettings.jsx'));
const AdminVenues = lazy(() => import('./pages/AdminVenues.jsx'));
const OwnerVenues = lazy(() => import('./pages/OwnerVenues.jsx'));
const OwnerVenue = lazy(() => import('./pages/OwnerVenue.jsx'));

const STAFF_ROLES = ['OWNER', 'STAFF', 'ADMIN'];

// One page: shows its skeleton (grey shapes) while its code is downloading.
// With `roles`, only people with one of those roles can open it.
function page(content, skeleton, roles) {
  const withSkeleton = <Suspense fallback={skeleton}>{content}</Suspense>;
  return roles ? <RequireRole roles={roles} skeleton={skeleton}>{withSkeleton}</RequireRole> : withSkeleton;
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />

      <Route element={<Layout />}>
        {/* Public: visitors may browse (rules-and-flows.md, "Visitor") */}
        <Route path="/find" element={page(<FindPitch />, <FindSkeleton />)} />
        <Route path="/venues/:venueId" element={page(<VenuePage />, <VenueSkeleton />)} />
        <Route path="/signin" element={page(<SignIn />, <FormSkeleton fields={2} />)} />
        <Route path="/signup" element={page(<SignUp />, <FormSkeleton fields={4} />)} />
        <Route path="/owner/signup" element={page(<SignUp owner />, <FormSkeleton fields={4} />)} />
        <Route path="/verify-email" element={page(<VerifyEmail />, <FormSkeleton fields={0} />)} />

        {/* Players only */}
        <Route path="/book" element={page(<BookSummary />, <SummarySkeleton />, ['PLAYER'])} />
        <Route path="/bookings/:bookingId" element={page(<BookingDone />, <SummarySkeleton />, ['PLAYER'])} />
        <Route path="/my-bookings" element={page(<MyBookings />, <BookingsSkeleton title="My bookings" />, ['PLAYER'])} />

        {/* Owners, staff and admins */}
        <Route path="/manage/bookings" element={page(<ManageBookings />, <TimelineSkeleton title="Venue bookings" />, STAFF_ROLES)} />

        {/* Owners only: set up venues (flow 3) */}
        <Route path="/owner/venues" element={page(<OwnerVenues />, <BookingsSkeleton title="My venues" />, ['OWNER'])} />
        <Route path="/owner/venues/:venueId" element={page(<OwnerVenue />, <FormSkeleton fields={5} wide />, ['OWNER'])} />

        {/* Admins only */}
        <Route path="/admin" element={page(<AdminSettings />, <FormSkeleton fields={1} />, ['ADMIN'])} />
        <Route path="/admin/venues" element={page(<AdminVenues />, <BookingsSkeleton title="Venues" />, ['ADMIN'])} />

        <Route path="*" element={page(<NotFound />, <FormSkeleton fields={0} />)} />
      </Route>
    </Routes>
  );
}

export default App;
