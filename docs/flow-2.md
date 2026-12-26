# Flow 2 — Reminder and cancellation

From **Flow 2** and **rules 5–7** in [rules-and-flows.md](rules-and-flows.md). If the two disagree, `rules-and-flows.md` wins.

**In one sentence:** three hours before the game the player gets an email and answers "We're coming" or cancels, so the owner knows early who comes and an empty slot can be booked again.

---

## 1. Flow steps

| # | Who | What the person does | What the system does | Screen |
|---|---|---|---|---|
| 1 | System | — | Every minute the server looks for confirmed games that start within **3 hours** and emails the player a reminder with two buttons: **"We're coming"** and **"Cancel booking"** (`backend/src/lib/reminders.js`). Once per booking (`Booking.reminderSentAt`). Not sent if the booking was made less than 3 hours before the start (they just got the confirmation email). | Email |
| 1a | Player | Taps **"We're coming"** (in the email, then on the page). | Saves `Booking.comingAt`. | `/bookings/:id?answer=coming` |
| 1b | Owner, Staff | Opens Venue bookings. | Shows **✅ Coming** next to the booking. | `/manage/bookings` |
| 2 | Player | Cancels **6 or more hours** before. | The page first says it is free. Status → **CANCELLED**, the slot is free again at once (`activeSlot` emptied), no strike. | `/bookings/:id` |
| 3 | Player | Cancels **less than 6 hours** before. | The page first warns about the ½ strike. Then: CANCELLED, slot free, **½ strike** (`Strike`, reason `LATE_CANCEL`, 0.5 points). | `/bookings/:id?answer=cancel` |
| 4 | System | — | Every player cancellation: the **owner gets an email**, and the player gets a confirmation email. | Email |
| 5 | Owner | Cancels a booking (e.g. broken lights) and writes a **reason**. | CANCELLED, slot free, the player gets an **email at once** with the reason, and **no strike**. | `/manage/bookings` |

**Our decision (not written in the rules):** withdrawing a booking *request* (PENDING, not yet approved) never gives a strike, because the venue had not accepted it yet. Change `routes/bookings.js` if you want it otherwise.

---

## 2. Screens

| Screen | Address | Who can open it | What this flow adds |
|---|---|---|---|
| One booking | `/bookings/:bookingId` | The **player** who made it | "Free cancel until …", **Cancel booking** (with a free / ½ strike warning), **We're coming** (from 3 hours before). The email buttons open it with `?answer=cancel` or `?answer=coming`. |
| Venue bookings | `/manage/bookings?date=…` | **Owner, Staff, Admin** | **Cancel** next to each upcoming confirmed booking (owners only, reason required), **✅ Coming**, and the reason under cancelled bookings. |

If the player is signed out when they tap a button in the email, they sign in first and then land on the same booking.

---

## 3. API endpoints

| Method | Address | Who | What it does |
|---|---|---|---|
| POST | `/api/bookings/:bookingId/cancel` | **Player** (own bookings only) | Cancel. Answers `{ booking, strike }` (`strike` = 0 or 0.5). |
| POST | `/api/bookings/:bookingId/coming` | **Player** (own bookings only) | "We're coming". Only confirmed games that haven't started. |
| POST | `/api/manage/bookings/:bookingId/cancel` | **Owner** (own venues only) | Body `{ reason }` (3–200 characters, required). |

What the server answers when it says no: **401** signed out · **403** wrong role · **404** someone else's booking · **409** already cancelled, or a request that is not approved yet (the owner uses Decline) · **422** the game already started · **400** no reason.

---

## 4. Business rules in this flow

All of these are checked **on the server** (`backend/src/lib/rules.js`).

| Rule | What the server does |
|---|---|
| **5.** Free cancellation until 6 hours before | Compares the time now with the start − 6 hours. Exactly 6 hours before is still free. Later → allowed, but ½ strike. |
| **6.** Late cancellation = ½ strike | Saves the cancellation and the strike **together** (one database transaction), so there is never one without the other. |
| **7.** 2 strike points in 60 days → requests | A ½ strike counts here: four late cancellations = 2 points, and the next bookings become requests (flow 1). |
| **2.** A cancelled slot is free | `Booking.activeSlot` is emptied, so somebody else can book it at once. |
| Flow 2, step 5: owner cancels | A reason is required, the player is emailed, and **never** gets a strike. |
| A reminder is sent once | The booking is marked before the email is sent, so two checks can't both send it. |

---

## 5. Roles and permissions

| Action | Visitor | Player | Owner | Staff | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| Get the reminder email | — | ✅ own bookings | — | — | — |
| "We're coming" | ❌ (→ sign in) | ✅ own only | ❌ | ❌ | ❌ |
| Cancel as a player | ❌ (→ sign in) | ✅ own only | ❌ | ❌ | ❌ |
| Cancel as the venue, with a reason | ❌ | ❌ | ✅ own venues only | ❌ | ❌ |
| See "✅ Coming" and cancel reasons | ❌ | own booking | ✅ own venues | ✅ their venue | ✅ all |
| Get the "a slot is free again" email | — | — | ✅ own venues | — | — |

---

## 6. Database changes

`Booking` gets `reminderSentAt` and `comingAt` (migration `20261208142705_flow2_reminders`). Cancelling uses the existing `cancelledAt`, `cancelledById`, `cancelReason` and the `Strike` table.

## 7. Not in this flow
- No-shows and "Played" (Flow 3, step 7).
- Reminders by SMS (not in version 1).
