# Flow 3 — Venue owner joins and runs a game night

From **Flow 3** and **rules 6, 9, 10, 13** in [rules-and-flows.md](rules-and-flows.md). If the two disagree, `rules-and-flows.md` wins.

**In one sentence:** an owner signs up and sets up a venue (photos, hours, pitches, prices, weekly teams), an admin approves it, and every evening the owner sees the bookings and marks each game Played or No-show.

---

## 1. Flow steps

| # | Who | What the person does | What the system does | Screen |
|---|---|---|---|---|
| 1 | Owner | Signs up as a venue owner (link on the landing page and the sign-up page). | Creates an **OWNER** account (the role comes from the address, never from the form) and sends the welcome email. | `/owner/signup` |
| 1a | Owner | Adds the venue: name, city, address, phone, description. | Saved as **PENDING**: players can't see it. | `/owner/venues` |
| 1b | Owner | Adds up to **4 photos**. | The browser makes each photo small first; the server checks that it really is a JPG, PNG or WebP. The first photo is the cover in the list. | `/owner/venues/:id` |
| 2 | Owner | Adds **opening hours** (per day: open/closed, from, until) and **pitches** (name, indoor/outdoor, players per side). | Checks closing is after opening, no day twice. | `/owner/venues/:id` |
| 3 | Owner | Sets **prices**: normal + optional evening price from an hour. | Saved in euro cents. A new price only affects new bookings (rule 9). | `/owner/venues/:id` |
| 4 | Owner | Adds **weekly teams** ("every Tuesday 20:00, Team Dardania"). | Real bookings are made for the next 14 days and the server adds new weeks every hour (`lib/recurring.js`). A week a player already booked, or a closed time, is **skipped** and shown to the owner. **Stop** cancels the team's future games. | `/owner/venues/:id` |
| 4a | Owner | *(rule 10)* **Closes** a pitch for some hours (maintenance, tournament). | Not allowed if a booking is in that time (cancel it first, with a reason). Players see those hours as not available. | `/owner/venues/:id` |
| 5 | Admin | Looks at the venue and taps **Approve**. | Only possible once the venue has opening hours and a pitch. Status → **APPROVED**, the **3-month free trial** starts (`trialEndsAt`), the owner gets an email. The admin can also **Suspend** (hidden again; existing bookings stay). Approving again after a suspension doesn't restart the trial. | `/admin/venues` |
| 6 | Owner, Staff | Opens **Bookings** every evening (today by default). | Shows all bookings of the day as a timeline, weekly teams marked "weekly". | `/manage/bookings` |
| 7 | Owner, Staff | After the start of a game, taps **Played** or **No-show**. | Possible from the start until 24 h after the end, once. **No-show = 1 strike** for a FushaGo player (rule 6) + an email. Not marked within 24 h → counts as **Played** automatically (`lib/auto-played.js`, every minute). | `/manage/bookings` |

---

## 2. Screens

| Screen | Address | Who can open it |
|---|---|---|
| Owner sign-up | `/owner/signup` | Everyone |
| My venues + Add a venue | `/owner/venues` | **Owner** |
| Venue set-up (details, photos, hours, pitches & prices, weekly teams, closed times) | `/owner/venues/:venueId` | **Owner** (own venues only) |
| Venues to approve / approved / suspended | `/admin/venues` | **Admin** |
| Venue bookings with Played / No-show buttons | `/manage/bookings` | **Owner, Staff** (admins only look) |

---

## 3. API endpoints

| Method | Address | Who | What it does |
|---|---|---|---|
| POST | `/api/auth/register-owner` | Everyone | Creates an **OWNER** account. |
| GET, POST | `/api/owner/venues` | Owner | My venues / add a venue (PENDING). |
| GET, PUT | `/api/owner/venues/:venueId` | Owner | One of my venues / edit details. |
| POST | `/api/owner/venues/:venueId/photos` | Owner | `{ image: "data:image/jpeg;base64,…" }`, 1 MB at most, 4 per venue. |
| DELETE | `/api/owner/photos/:photoId` | Owner | Delete one of my photos (and its file). |
| GET | `/api/photos/:fileName` | Everyone | Shows a photo. |
| PUT | `/api/owner/venues/:venueId/hours` | Owner | `{ days: [{ dayOfWeek, openHour, closeHour }] }` replaces all hours; a missing day = closed. |
| POST | `/api/owner/venues/:venueId/pitches` | Owner | Add a pitch `{ name, surface, playersPerSide, priceCents, peakPriceCents?, peakFromHour? }`. |
| PUT | `/api/owner/pitches/:pitchId` | Owner | Edit a pitch (+ `isActive`). |
| POST | `/api/owner/pitches/:pitchId/recurring` | Owner | `{ teamName, dayOfWeek, startHour, startDate, endDate? }` → `{ recurring, created, skipped }`. |
| DELETE | `/api/owner/recurring/:recurringId` | Owner | Stop a weekly team; its future games are cancelled. |
| POST | `/api/owner/pitches/:pitchId/blocks` | Owner | `{ date, fromHour, toHour, reason }`. A booking in that time → 409. |
| DELETE | `/api/owner/blocks/:blockId` | Owner | Open the hours again. |
| GET | `/api/admin/venues?status=PENDING` | Admin | Venues by status. |
| POST | `/api/admin/venues/:venueId/approve` | Admin | Approve (starts the trial the first time). |
| POST | `/api/admin/venues/:venueId/suspend` | Admin | Hide from players. |
| POST | `/api/manage/bookings/:bookingId/played` | Owner, Staff | Mark Played. |
| POST | `/api/manage/bookings/:bookingId/no-show` | Owner, Staff | Mark No-show (1 strike). |

Ownership is always inside the database query: another owner's venue, pitch, photo, weekly team or block → **404**.

---

## 4. Business rules in this flow

All of these are checked **on the server**.

| Rule | What the server does |
|---|---|
| **1.** Slots are 1 hour, inside opening hours | Hours are whole numbers 0–24 and closing is after opening. The slots players see come from them. |
| **2.** One booking per pitch per slot | Weekly games use the same unique `activeSlot` as player bookings, so a team can never land on top of a player. |
| **6.** No-show = 1 strike | Saved together with the status, only for FushaGo players (a weekly team has no account). One mark per game; a second one → 409. |
| **7.** 2 strike points in 60 days → requests | No-shows count here (flow 1). |
| **9.** Price changes don't touch existing bookings | A changed price is only used for new bookings. |
| **10.** Owners can close slots | Closing is refused (409) while a booking is in that time. |
| **13.** Visible only when approved and subscribed | PENDING and SUSPENDED venues are in no list, and their slots → 404. |
| Flow 3, step 5: the free trial | 3 months from the first approval; never restarted. |
| Flow 3, step 7: 24 hours to mark | Before the start or more than 24 h after the end → 422. Not marked → **Played**. |

---

## 5. Roles and permissions

| Action | Visitor | Player | Owner | Staff | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| Sign up as an owner | ✅ | — | — | — | — |
| Add / edit a venue, photos, hours, pitches, prices | ❌ | ❌ | ✅ own venues | ❌ | ❌ |
| Weekly teams, closing hours | ❌ | ❌ | ✅ own venues | ❌ | ❌ |
| Approve / suspend a venue | ❌ | ❌ | ❌ (not even their own) | ❌ | ✅ |
| See the bookings of a day | ❌ | ❌ | ✅ own venues | ✅ their venue | ✅ all |
| Mark Played / No-show | ❌ | ❌ | ✅ own venues | ✅ their venue | ❌ |
| See photos of a venue | ✅ | ✅ | ✅ | ✅ | ✅ |

---

## 6. Database changes

New model **VenuePhoto** (`venueId`, `fileName`, `createdAt`), migration `20261226205449_venue_photos`. The picture itself is a file (see [integrations.md](integrations.md)). Everything else uses models that already existed: `Venue`, `OpeningHours`, `Pitch`, `RecurringBooking`, `SlotBlock`, `Booking`, `Strike`.

## 7. Not in this flow (yet)
- **Adding staff** accounts from the website (staff come from the seed for now).
- **Walk-in / phone bookings** by staff.
- **Subscriptions after the trial** (€19/month) and blocking abusive users (admin).
