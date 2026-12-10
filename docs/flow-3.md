# Flow 3 — Venue owner joins and runs a game night

From **Flow 3** and **rules 6, 9, 10, 13** in [rules-and-flows.md](rules-and-flows.md). If the two disagree, `rules-and-flows.md` wins.

## 1. Flow steps

| # | What the person does | What the system does |
|---|---|---|
| 1 | Owner signs up at **/owner/signup** (link on the landing page and the sign-up page), then adds the venue: name, city, address, phone, description. | Creates an **OWNER** account (the role comes from the address, never from the form). The venue is saved as **PENDING**: players can't see it. |
| 2 | Adds **opening hours** (per day: open/closed, from, until) and **pitches** (name, indoor/outdoor, players per side). | Checks closing is after opening, no day twice. |
| 3 | Sets **prices**: normal + optional evening price from an hour. | Saved in euro cents. A new price only affects new bookings (rule 9). |
| 4 | Adds **weekly teams** ("every Tuesday 20:00, Team Dardania"). | Real bookings are made for the next 14 days and the server adds new weeks every hour (`lib/recurring.js`). A week a player already booked, or a closed time, is **skipped** and shown to the owner. **Stop** cancels the team's future games. |
| 4a | *(rule 10)* **Closes** a pitch for some hours (maintenance, tournament). | Not allowed if a booking is in that time (cancel it first, with a reason). Players see those hours as not available. |
| 5 | **Admin** opens **Venues** (`/admin/venues`) and taps **Approve**. | Only possible once the venue has opening hours and a pitch. Status → **APPROVED**, the **3-month free trial** starts (`trialEndsAt`), the owner gets an email. The admin can also **Suspend** (hidden again; existing bookings stay). Approving again after a suspension doesn't restart the trial. |
| 6 | Every evening the owner opens **Bookings** (`/manage/bookings`, today by default). | Shows all bookings of the day as a timeline, with weekly teams marked "weekly". |
| 7 | After the start of a game, the owner **or staff** taps **Played** or **No-show**. | Possible from the start until 24 h after the end, once. **No-show = 1 strike** for a FushaGo player (rule 6) + an email. Not marked within 24 h → counts as **Played** automatically (`lib/auto-played.js`, every minute). Admins can't mark. |

## 2. Screens

| Screen | Address | Who |
|---|---|---|
| Owner sign-up | `/owner/signup` | Everyone |
| My venues + Add a venue | `/owner/venues` | Owner |
| Venue set-up (details, hours, pitches & prices, weekly teams, closed times) | `/owner/venues/:id` | Owner (own venues only) |
| Venues to approve / approved / suspended | `/admin/venues` | Admin |
| Played / No-show buttons | `/manage/bookings` | Owner, Staff |

## 3. API endpoints

| Method | Address | Who | What it does |
|---|---|---|---|
| POST | `/api/auth/register-owner` | Everyone | Creates an **OWNER** account. |
| GET, POST | `/api/owner/venues` | Owner | My venues / add a venue (PENDING). |
| GET, PUT | `/api/owner/venues/:id` | Owner | One of my venues / edit details. |
| PUT | `/api/owner/venues/:id/hours` | Owner | `{ days: [{ dayOfWeek, openHour, closeHour }] }` replaces all hours; a missing day = closed. |
| POST | `/api/owner/venues/:id/pitches` | Owner | Add a pitch `{ name, surface, playersPerSide, priceCents, peakPriceCents?, peakFromHour? }`. |
| PUT | `/api/owner/pitches/:id` | Owner | Edit a pitch (+ `isActive`). |
| POST | `/api/owner/pitches/:id/recurring` | Owner | `{ teamName, dayOfWeek, startHour, startDate, endDate? }` → `{ recurring, created, skipped }`. |
| DELETE | `/api/owner/recurring/:id` | Owner | Stop a weekly team; its future games are cancelled. |
| POST | `/api/owner/pitches/:id/blocks` | Owner | `{ date, fromHour, toHour, reason }`. A booking in that time → 409. |
| DELETE | `/api/owner/blocks/:id` | Owner | Open the hours again. |
| GET | `/api/admin/venues?status=PENDING` | Admin | Venues by status. |
| POST | `/api/admin/venues/:id/approve` | Admin | Approve (starts the trial the first time). |
| POST | `/api/admin/venues/:id/suspend` | Admin | Hide from players. |
| POST | `/api/manage/bookings/:id/played` | Owner, Staff | Mark Played. |
| POST | `/api/manage/bookings/:id/no-show` | Owner, Staff | Mark No-show (1 strike). |

Ownership is always inside the database query: another owner's venue, pitch, weekly team or block → **404**.

## 4. Database changes
None. Flow 3 uses the models that already existed: `Venue`, `OpeningHours`, `Pitch`, `RecurringBooking`, `SlotBlock`, `Booking`, `Strike`.

## 5. Not in this flow (yet)
- **Venue photos** (needs file storage: later).
- **Adding staff** accounts from the website (staff come from the seed for now).
- **Walk-in / phone bookings** by staff.
- **Subscriptions after the trial** (€19/month) and blocking abusive users (admin).
