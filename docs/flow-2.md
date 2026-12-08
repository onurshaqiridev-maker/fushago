# Flow 2 — Reminder and cancellation

From **Flow 2** and **rule 5** in [rules-and-flows.md](rules-and-flows.md). If the two disagree, `rules-and-flows.md` wins.

## 1. Flow steps

| # | What happens | What the system does |
|---|---|---|
| 1 | **3 hours before** a confirmed game | Every minute the server looks for confirmed bookings that start within 3 hours and emails the player a reminder with two links: **"We're coming"** and **"Cancel booking"** (`backend/src/lib/reminders.js`). Sent once per booking (`Booking.reminderSentAt`). Not sent if the booking was made less than 3 hours before the start (they just got the confirmation email). |
| 1a | Player taps **"We're coming"** | Saved in `Booking.comingAt`. The owner sees **✅ Coming** in Venue bookings. The button shows on the booking page from 3 hours before the start. |
| 2 | Player cancels **6 or more hours** before | Free. Status → **CANCELLED**, the slot is free again at once (`activeSlot` emptied). |
| 3 | Player cancels **less than 6 hours** before | Allowed, slot free again, the player gets **½ strike** (`Strike`, reason `LATE_CANCEL`, 0.5 points). The page warns before they confirm. |
| 4 | Any player cancellation | The **owner gets an email**. The player gets a confirmation email too. |
| 5 | **Owner cancels** (e.g. broken lights) | Owner must give a **reason**. Status → CANCELLED, slot free, the player gets an **email at once**, and **no strike**. |

**Our decision (not written in the rules):** withdrawing a booking *request* (PENDING, not yet approved) never gives a strike, because the venue had not accepted it yet. Change `routes/bookings.js` if you want it otherwise.

## 2. Screens

| Screen | What's new |
|---|---|
| `/bookings/:id` (player) | "Free cancel until …", **Cancel booking** (with a free / ½ strike warning), **We're coming** (from 3 h before). Email links open it with `?answer=cancel` or `?answer=coming`. |
| `/manage/bookings` (owner) | **Cancel** next to each upcoming confirmed booking (reason required), **✅ Coming**, and the cancel reason under cancelled bookings. Staff and admins only see. |

## 3. API endpoints

| Method | Address | Who | What it does |
|---|---|---|---|
| POST | `/api/bookings/:id/cancel` | Player (own bookings only) | Cancel. Answers `{ booking, strike }` (`strike` = 0 or 0.5). Already cancelled → 409, already started → 422, someone else's → 404. |
| POST | `/api/bookings/:id/coming` | Player (own bookings only) | "We're coming". Only confirmed games that haven't started. |
| POST | `/api/manage/bookings/:id/cancel` | **Owner** (own venues only) | Body `{ reason }` (3–200 characters, required). Requests (PENDING) → 409, use Decline. Already started → 422. |

## 4. Database changes

`Booking` gets `reminderSentAt` and `comingAt` (migration `20261208142705_flow2_reminders`). Cancelling uses the existing `cancelledAt`, `cancelledById`, `cancelReason` and the `Strike` table.

## 5. Not in this flow
- No-shows and "Played" (Flow 3, step 7).
- Real emails: still printed in the back-end terminal in development.
