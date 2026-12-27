# Flow 1 — Player signs up and books a pitch

This is the first flow we build end to end. It comes from **Flow 1** in [rules-and-flows.md](rules-and-flows.md).
If this file and `rules-and-flows.md` disagree, `rules-and-flows.md` wins.

**Why this flow first:** it is the reason FushaGo exists. A player sees a free slot and books it in 30 seconds, and the owner sees the booking without a phone call. Flows 2 and 3 (reminders, cancellations, owner set-up) only make sense once bookings exist.

---

## 1. Flow steps

| # | What the person does | What the system does |
|---|---|---|
| 1 | Opens FushaGo (landing page or a shared link). | Shows the landing page with a **"Find a pitch"** button. |
| 2 | Chooses a **city** and a **date** (today up to 14 days ahead). | Lists the visible venues in that city and how many free slots each has that day. |
| 3 | Picks a venue, then a pitch, then a **free 1-hour slot**. | Shows every slot of every pitch for that day: free slots in green, taken / blocked / too-late slots in grey. |
| 4 | Taps **"Book"**. | If not signed in → sends them to **Sign in** (with a link to **Sign up**). After signing in they come back to the same slot. |
| 4a | *New user:* signs up with **name, email, phone, password**. | Creates a **PLAYER** account and sends a **confirm-your-email** link. |
| 4b | Opens the email link. | Marks the email as confirmed (rule 11). |
| 5 | Sees the **booking summary**. | Shows venue, pitch, date, time, price, "Pay at the venue", and the free-cancellation deadline (start − 6 hours). |
| 6 | Taps **"Confirm booking"**. | Checks every rule again on the server, saves the booking with the price copied from the pitch. Normal player → **CONFIRMED**. Player with 2+ strike points in the last 60 days → **PENDING** (a request the owner must approve). |
| 7 | — | Sends a **booking confirmation email** to the player. The owner and staff see the booking in **Venue bookings**. |
| 7a | — | *Only for a PENDING request:* the **venue owner** gets an email ("new booking request") with the player, time, price, phone, the **answer deadline** (1 hour before the start) and a link to Venue bookings. |
| 7b | *Only for a PENDING request:* the **owner** taps **Approve** or **Decline** (with an optional reason) under "Requests waiting". | Approve → **CONFIRMED**. Decline → **CANCELLED**, the slot is free again at once, and the player gets **no strike**. Either way the player gets an email. |
| 7c | *Nobody answered:* 1 hour before the start the request is still PENDING. | Every minute the server declines such requests automatically: **CANCELLED**, slot released (others can still book it until 30 min before), reason "The venue did not answer the request in time (by 1 hour before the start).", the player gets an email and **no strike** (`backend/src/lib/expire-requests.js`). |
| 8 | Taps **"Share in WhatsApp"**. | Opens WhatsApp with the place, date, time and the **per-person price** (price ÷ 10 players). |

Payment: **none online.** The player pays at the venue (rule 8). There is no payment step and no payment status, because v1 has no online payments.

---

## 2. Screens

| Screen | Address | Who can open it |
|---|---|---|
| Landing page (exists) + "Find a pitch" button | `/` | Everyone |
| Find a pitch: city + date → list of venues | `/find` | Everyone |
| Venue: pitches and slots for the chosen date | `/venues/:venueId?date=…` | Everyone |
| Sign up | `/signup` | Signed-out people |
| Sign in | `/signin` | Signed-out people |
| Confirm email (opened from the email link) | `/verify-email?token=…` | Everyone |
| Booking summary + "Confirm booking" | `/book?venue=…&pitch=…&start=…` | **Player** (others are sent to sign in) |
| Booking done + "Share in WhatsApp" | `/bookings/:bookingId` | The player who made it |
| My bookings | `/my-bookings` | **Player** |
| Venue bookings + "Requests waiting" (Approve / Decline buttons for owners) | `/manage/bookings?date=…` | **Owner, Staff, Admin** (only owners answer requests) |

A small header on every screen shows the logo, and either **Sign in** or the user's name with **Sign out**.

---

## 3. API endpoints

All addresses start with `/api` (except `/health`). The front end talks to the back end through these only.

### Public (no sign-in needed)

| Method | Address | What it does |
|---|---|---|
| GET | `/health` | Server and database are running. |
| POST | `/api/auth/register` | Create a **player** account. Body: `name, email, phone, password`. |
| POST | `/api/auth/login` | Sign in. Body: `email, password`. Sets the session cookie. |
| POST | `/api/auth/verify-email` | Confirm the email. Body: `token`. |
| GET | `/api/cities` | Cities that have visible venues. |
| GET | `/api/venues?city=…&date=YYYY-MM-DD` | Visible venues in a city, with the number of free slots that day (counted the same way as the slots list, so it depends on who is signed in). |
| GET | `/api/venues/:venueId/slots?date=YYYY-MM-DD` | The venue, its pitches, and each slot's time, price and state (`free`, `taken`, `blocked`, `unavailable` = too soon or too far ahead). For a signed-in player who needs approval (rule 7), slots less than 2 hours ahead are also `unavailable`, and `needsApproval: true` lets the page explain why. Never shows who booked. |

These browse endpoints are public on purpose: the **Visitor** role in `rules-and-flows.md` may "browse venues and pitches, see free slots and prices".

### Signed in (any role)

| Method | Address | What it does |
|---|---|---|
| GET | `/api/auth/me` | Who am I (id, name, email, role, email confirmed?). |
| POST | `/api/auth/logout` | Sign out: deletes the session on the server and clears the cookie. |
| POST | `/api/auth/resend-verification` | Send the confirm-email link again. |

### Player only

| Method | Address | What it does |
|---|---|---|
| POST | `/api/bookings` | Book a slot. Body: `pitchId, startsAt`. Returns the booking (`CONFIRMED` or `PENDING`). |
| GET | `/api/bookings/mine` | My bookings, newest first. |
| GET | `/api/bookings/:bookingId` | One of **my** bookings (anyone else's → 404). |

### Owner, Staff, Admin

| Method | Address | What it does |
|---|---|---|
| GET | `/api/manage/bookings?date=YYYY-MM-DD` | Bookings on that day at the venues this person may see: an owner sees **their own** venues, staff see the venue they **work at**, an admin sees all. |
| GET | `/api/manage/requests` | **PENDING** requests that can still be answered (more than 1 hour before the start), at the venues this person may see. Each has `answerBy`. |

### Owner only (rule 7: "approve booking requests")

| Method | Address | What it does |
|---|---|---|
| POST | `/api/manage/bookings/:bookingId/approve` | PENDING → CONFIRMED. Only for bookings at **this owner's** venues (others → 404). Already answered → 409. Less than 1 hour before the start → 422. |
| POST | `/api/manage/bookings/:bookingId/decline` | Body: `reason` (optional, max 200 characters). PENDING → CANCELLED, slot free again, no strike. Same checks as approve. |

### Answers the server gives

| Code | When |
|---|---|
| 200 / 201 | OK / created. |
| 400 | The input is wrong or missing (e.g. bad email, missing pitch, invalid date). |
| 401 | Not signed in, or the session expired. |
| 403 | Signed in, but this role may not do this (e.g. an owner trying to book), or the email is not confirmed yet. |
| 404 | Not found — also used for someone else's booking, so we don't reveal that it exists. |
| 409 | Conflict: "Just taken, pick another time", the slot is blocked by the venue, or an account with this email already exists. |
| 415 | A request that changes data was not sent as JSON (protection against other websites' forms). |
| 422 | A business rule says no (not on the hour, venue closed then, too late, more than 14 days ahead, already 2 future bookings, venue not taking bookings). |
| 429 | Too many sign-in / sign-up attempts; try again later. |

Every error answer has the same shape: `{ "error": "A clear message for the user" }`.

---

## 4. Business rules in this flow

All of these are checked **on the server**. The front end checks some too, but only to give faster feedback.

| Rule | What the server does |
|---|---|
| **1.** Slots are 1 hour, on the hour, inside opening hours | `startsAt` must be exactly on the hour (venue's local time, Europe/Belgrade) and inside that weekday's `OpeningHours`. `endsAt` = `startsAt` + 1 hour. |
| **2.** One booking per pitch per slot | A database **unique key** on "pitch + start time" for active bookings. If two people confirm at the same moment, the database accepts only the first; the second gets **409 "Just taken, pick another time."** |
| **3.** Book up to 14 days ahead, at least 30 min before | Start must be more than 30 minutes from now and no more than 14 days from now. |
| **4.** At most 2 future bookings per player | Counts the player's `PENDING` + `CONFIRMED` bookings that have not started. A 3rd one → 422. The server saves bookings **one at a time** (`backend/src/lib/queue.js`), so two quick clicks can't both slip through. |
| **7.** 2 strike points in 60 days → requests | Adds up the player's strike points from the last 60 days. 2 or more → the booking is saved as **PENDING**. A pending booking still holds the slot until the owner answers. Only the **owner** of that venue can approve or decline; a request can be answered only once (if approve and decline arrive at the same moment, the first wins and the other gets 409). Declining gives **no strike**. The owner is **emailed** when a new request arrives. Requests can be made only until **2 hours before** the start (otherwise 422); those later slots are shown **grey** to such players, with a short note. The owner must answer by **1 hour before** the start; after that the request is declined automatically (checked every minute), with no strike, and the owner can no longer answer it (422). |
| **8.** Pay at the venue | No payment step. The summary says "Pay at the venue". |
| **9.** Price changes don't touch existing bookings | The price (normal or peak, by hour) is copied into `Booking.priceCents` when booking. |
| **10.** Blocked slots | A slot covered by a `SlotBlock` can't be booked. |
| **11.** Email confirmed before first booking | No confirmed email → 403 "Confirm your email first". |
| **12.** Per-person price | Shown only in the WhatsApp share text: price ÷ (players per side × 2), normally 10. |
| **13.** Only approved + active venues | Only venues with status `APPROVED` and subscription `TRIAL` / `ACTIVE` are listed and bookable. Pitch must be active. |

Money is always in **euro cents** (whole numbers).

---

## 5. Roles and permissions

| Action | Visitor | Player | Owner | Staff | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| Browse cities, venues, slots | ✅ | ✅ | ✅ | ✅ | ✅ |
| Sign up (always creates a Player) | ✅ | — | — | — | — |
| Sign in / sign out / who am I | sign in | ✅ | ✅ | ✅ | ✅ |
| Book a slot | ❌ (→ sign in) | ✅ | ❌ | ❌ | ❌ |
| See own bookings | ❌ | ✅ own only | — | — | — |
| See bookings of a venue | ❌ | ❌ | ✅ own venues | ✅ their venue | ✅ all |
| See who booked (name, phone) | ❌ | ❌ | ✅ own venues | ✅ their venue | ✅ |
| See waiting requests | ❌ | ❌ | ✅ own venues | ✅ their venue | ✅ |
| **Approve / decline** a request | ❌ | ❌ | ✅ own venues only | ❌ | ❌ |

**Safety rules:**
- Sign-up **always** creates a `PLAYER`. If someone sends `"role": "ADMIN"` it is ignored. Owners sign up at `/owner/signup` (Flow 3); staff and admin accounts are created by the seed script.
- "Own data only" is enforced **inside the database query** (e.g. `where: { playerId: me.id }`), not by hiding buttons.
- Passwords are stored only as **bcrypt hashes**, never as plain text.

---

## 6. Database changes

| Change | Why |
|---|---|
| New model **Session** (`id`, `tokenHash` unique, `userId`, `expiresAt`, `createdAt`) | Keeps who is signed in. The cookie holds a long random token; the database keeps only its SHA-256 hash, so a leaked database can't be used to sign in. Deleting the row = signed out. |
| **User** gets `emailVerifyTokenHash` and `emailVerifyExpiresAt` | For the confirm-email link (rule 11). Only the hash is stored. |
| **Booking** gets `activeSlot` (text, **unique**, can be empty) | Holds `"pitchId:startTime"` from the moment a slot is booked. The database refuses a second booking with the same value (rule 2). When a booking is cancelled (Flow 2) it must be set back to empty, so the slot is free again. |

All other models (`Venue`, `Pitch`, `OpeningHours`, `SlotBlock`, `Strike` …) already exist and are only read in this flow. Declining a request uses the existing `Booking.cancelledAt`, `cancelledById` and `cancelReason` fields (no new migration).

Migration: `backend/prisma/migrations/20261206123529_auth_and_booking_slot/`.

---

## 7. Not in this flow

- Cancelling a booking, reminders, strikes being given (Flow 2).
- Owner sign-up, creating venues/pitches/prices/opening hours, admin approval (Flow 3).
- Walk-in / phone bookings by staff, no-shows, slot blocking screens.
- Password reset, changing account details.
- Payment online (not in version 1).

**Added later:** emails are now really sent, in development to a test inbox, and the AI helper "Describe your game" on `/find` can fill in the search for the player. See [integrations.md](integrations.md).
