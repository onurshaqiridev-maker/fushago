# Flow 2 — Reminder and cancellation

This is the second flow we build. It comes from **Flow 2** and rules **5** and **10** in [rules-and-flows.md](rules-and-flows.md).
If this file and `rules-and-flows.md` disagree, `rules-and-flows.md` wins.

**Why this flow next:** no-shows are the owner's biggest pain (see `business.md`). A reminder 3 hours before, an easy way to cancel, and a small penalty for late cancellations are what make FushaGo reduce no-shows. It also builds on Flow 1: a booking must exist before it can be reminded or cancelled.

Items marked **(proposed)** are details the rules don't spell out. They are waiting for the product owner's OK.

---

## 1. Flow steps

### A. Reminder
| # | What happens | What the system does |
|---|---|---|
| 1 | **3 hours before** a confirmed game. | The server (checking every minute) sends the player **one** reminder email with two buttons: **"We're coming"** and **"Cancel booking"**. |
| 2 | The player taps a button in the email. | It opens the **booking page** in FushaGo (sign-in if needed). **(proposed)** The email link alone changes nothing: email apps open links automatically to scan them, which would otherwise cancel bookings by accident. The player confirms on the page. |
| 3 | The player taps **"We're coming"**. | **(proposed)** The booking is marked "coming". The owner sees **✓ Coming** next to it in Venue bookings. |

### B. The player cancels
| # | What the player does | What the system does |
|---|---|---|
| 4 | Opens the booking (from the reminder, My bookings or the confirmation email) and taps **"Cancel booking"**. | Before confirming, the page says clearly whether it's **free** or a **late cancellation (½ strike)**. |
| 5 | Confirms. | **6 hours or more before the start** → free. **Less than 6 hours** → allowed, and the player gets **½ strike** (`Strike`, reason `LATE_CANCEL`). Either way: status **CANCELLED**, the slot is **free again at once**. |
| 6 | — | The **owner is emailed** about every cancellation (who, when, late or not). The cancellation shows in Venue bookings. |

### C. The owner cancels
| # | What the owner does | What the system does |
|---|---|---|
| 7 | In **Venue bookings**, taps **"Cancel"** on a confirmed booking (e.g. broken lights). | Asks for a **reason**: **(proposed)** a short list (*Broken lights*, *Pitch maintenance*, *Bad weather*, *Tournament or private event*, *Other* + text). |
| 8 | Confirms. | Status **CANCELLED**, slot free again, the player gets an **email right away** with the reason, and **no strike**. |

---

## 2. Screens

| Screen | Address | Change |
|---|---|---|
| Booking page (player) | `/bookings/:bookingId` | New **"We're coming"** button (confirmed, not started) and **"Cancel booking"** button, which shows "free" or "½ strike" before confirming. |
| My bookings | `/my-bookings` | Shows "✓ Coming" on bookings the player confirmed. |
| Venue bookings (owner) | `/manage/bookings` | New **"Cancel"** button with reason picker on confirmed upcoming bookings (owners only). Shows **✓ Coming**, and for cancelled bookings who cancelled (player / venue) and the reason. |

No new pages.

---

## 3. API endpoints

### Player only (own bookings; anyone else's → 404)
| Method | Address | What it does |
|---|---|---|
| POST | `/api/bookings/:bookingId/cancel` | Cancels the player's booking. Returns the booking and whether a ½ strike was given. Only `CONFIRMED` or `PENDING` (else 409); only before the start (else 422). |
| POST | `/api/bookings/:bookingId/coming` | "We're coming". Only `CONFIRMED`, before the start. Doing it twice is harmless. |

### Owner only (bookings at their own venues; others → 404)
| Method | Address | What it does |
|---|---|---|
| POST | `/api/manage/bookings/:bookingId/cancel` | Body: `reason` (**required**, 3–200 characters). Only `CONFIRMED` bookings before the start (a `PENDING` request is **declined** instead, as in Flow 1). No strike. |

### Changed
| Method | Address | Change |
|---|---|---|
| GET | `/api/manage/bookings` | Each booking also has `comingConfirmedAt`, `cancelReason` and `cancelledBy` (`player`, `venue` or `system`). |
| GET | `/api/bookings/:id`, `/mine` | Also `comingConfirmedAt` and `cancelledBy`. |

### Background job (no address)
Every minute, next to the existing "auto-decline requests" check: send due reminders.

---

## 4. Business rules in this flow

| Rule | What the server does |
|---|---|
| **5.** Free cancellation until 6 hours before | Cancel ≥ 6 h before the start → no strike. < 6 h → `Strike` with **0.5** points, reason `LATE_CANCEL`, linked to the booking. The 6 h are measured on the server's clock at the moment of cancelling. |
| **5 / 7.** Pending requests | **(proposed)** Cancelling a `PENDING` request is **always free**: the venue never accepted it. |
| Flow 2.1 Reminder 3 h before | Sent once per booking (`reminderSentAt`), only for `CONFIRMED` bookings, only if the booking was made **more than 3 hours** before the start (someone who books 1 hour ahead just got their confirmation). Never after the start, even if the server was switched off. |
| Flow 2.2–2.3 Slot free again | Cancelling empties `Booking.activeSlot`, so the slot is bookable again immediately (rule 2). |
| Flow 2.4 Owner notified | An email to the venue owner for every **player** cancellation. |
| Flow 2.5 / rule 10 Owner cancels with a reason | Reason required. Player emailed at once. No strike. |
| One answer only | A booking can be cancelled once. Two clicks, or player and owner at the same moment → the first wins, the other gets **409**, and only one strike can ever be created. |
| No cancelling after the start | After the start → **422**. (What happened then is a no-show question: Flow 3.) |

---

## 5. Roles and permissions

| Action | Visitor | Player | Owner | Staff | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| Cancel a booking | ❌ | ✅ own only | ✅ own venues, with reason | ❌ | ❌ |
| "We're coming" | ❌ | ✅ own only | ❌ | ❌ | ❌ |
| Receive reminder email | — | ✅ | — | — | — |
| Notified of player cancellations | — | — | ✅ own venues | — | — |
| See cancellations and "Coming" | ❌ | own | ✅ own venues | ✅ their venue | ✅ all |

Staff can't cancel: in `rules-and-flows.md` cancelling is listed for the owner only. Admins are for support and have no cancel right in v1.

---

## 6. Database changes

| Change | Why |
|---|---|
| **Booking** gets `reminderSentAt` (date, can be empty) | So each reminder is sent only once, even if the check runs every minute or the server restarts. |
| **Booking** gets `comingConfirmedAt` (date, can be empty) | **(proposed)** Saves "We're coming" so the owner can see it. |

`Strike`, `cancelledAt`, `cancelledById` and `cancelReason` already exist. One migration: `flow2_reminder_and_coming`.

---

## 7. Not in this flow

- Marking **Played / No-show** and the 1-strike no-show penalty (Flow 3, step 7, and rule 6).
- Slot blocking screens (rule 10). The owner cancels here; blocking comes with Flow 3.
- Showing players their strike total. They see the ½-strike warning when they cancel late.
- SMS or WhatsApp reminders (not in v1). Reminders are email only, and in development they are printed in the back-end terminal.
