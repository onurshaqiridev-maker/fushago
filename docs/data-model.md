# FushaGo — Data model

These are the things FushaGo stores. They come from the roles, flows and rules in [rules-and-flows.md](rules-and-flows.md).
The real source is [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma); the tables are created by the migrations in `backend/prisma/migrations/` (first `init`, then `auth_and_booking_slot` for sign-in and the double-booking guard).

![FushaGo data model](data-model.png)

*(The picture shows the first version; the `Session`, `Setting` and `VenuePhoto` tables and the new fields below are not drawn in it yet. The Mermaid diagram further down is up to date.)*

## The models in plain words

| Model | What it is | Links to |
|---|---|---|
| **User** | Anyone with an account. `role` says if they are a PLAYER, OWNER, STAFF or ADMIN. The password is stored only as a bcrypt hash. `emailVerifyTokenHash` is the (hashed) confirm-email link. | owns Venues, makes Bookings, gets Strikes, has Sessions |
| **Session** | One signed-in browser. The cookie holds a random token; the database keeps only its SHA-256 hash. Deleting the row signs the user out. | User |
| **Venue** | A sports centre. Starts as `PENDING` until an admin approves it; has a subscription status (TRIAL / ACTIVE / EXPIRED). | belongs to one owner (User), has Pitches, OpeningHours, Staff |
| **VenuePhoto** | One photo of a venue. Only the file name; the picture is a file in `backend/uploads/`. At most 4 per venue, the first is the cover. | Venue |
| **VenueStaff** | Connects a STAFF user to the venue they work at. | Venue + User |
| **OpeningHours** | When a venue is open, one row per day of the week (e.g. Monday 16–24). | Venue |
| **Pitch** | One football pitch inside a venue, with its normal price and optional evening (peak) price. | Venue, has Bookings, RecurringBookings, SlotBlocks |
| **Booking** | One reserved hour on one pitch. Saves the price at the moment of booking. Status: PENDING, CONFIRMED, CANCELLED, PLAYED, NO_SHOW. `activeSlot` ("pitchId:startTime", unique) stops double bookings; it is emptied when a booking is cancelled. `reminderSentAt` / `comingAt`: the 3-hour reminder and the player's "We're coming" (flow 2). | Pitch, player (User, empty for walk-ins), creator (User), maybe a RecurringBooking |
| **RecurringBooking** | A team that plays every week at the same time ("every Tuesday 20:00"). | Pitch, creates Bookings |
| **SlotBlock** | Time the owner closed a pitch (maintenance, tournament). | Pitch |
| **Setting** | A website setting the admin changes at `/admin`, e.g. the Claude API key (`ANTHROPIC_API_KEY`). One row per setting. | — |
| **Strike** | A penalty: 1 point for a no-show, 0.5 for a late cancellation. | the player (User) and the Booking it came from |

## Which rule lives where

| Rule (from rules-and-flows.md) | Where in the data |
|---|---|
| 1. Slots are 1 hour, within opening hours | `Booking.startsAt` / `endsAt`, `OpeningHours` |
| 2. One booking per pitch per slot | `Booking.activeSlot` is **unique** in the database. It is filled when booking and emptied on cancellation, so cancelled bookings don't block the slot. |
| 6–7. No-shows, strikes, 2 points in 60 days | `Booking.status = NO_SHOW`, `Strike.points`, `Strike.createdAt` |
| 9. Price changes don't affect existing bookings | `Booking.priceCents` is copied from the pitch when booked |
| 10. Owners can block slots | `SlotBlock` |
| 11. Email must be confirmed | `User.emailVerifiedAt` (set by the link in `emailVerifyTokenHash`) |
| 13. Venue visible only when approved and subscribed | `Venue.status`, `Venue.subscriptionStatus` |

Money is stored in **euro cents** as whole numbers (`2500` = €25.00) to avoid rounding errors.

## Same diagram as code

GitHub draws this automatically:

```mermaid
erDiagram
    User ||--o{ Venue : "owns"
    User ||--o{ VenueStaff : "works as"
    Venue ||--o{ VenueStaff : "has"
    Venue ||--o{ OpeningHours : "is open"
    Venue ||--o{ VenuePhoto : "shows"
    Venue ||--|{ Pitch : "has"
    Pitch ||--o{ Booking : "is booked in"
    Pitch ||--o{ RecurringBooking : "has weekly"
    Pitch ||--o{ SlotBlock : "is blocked by"
    User |o--o{ Booking : "plays in"
    User ||--o{ Booking : "creates"
    RecurringBooking |o--o{ Booking : "generates"
    User ||--o{ Strike : "gets"
    User ||--o{ Session : "is signed in with"
    Booking ||--o{ Strike : "causes"
```

## For dbdiagram.io

Paste this at [dbdiagram.io](https://dbdiagram.io/d) to see and edit the diagram there:

```dbml
Table User {
  id int [pk, increment]
  name varchar
  email varchar [unique]
  phone varchar
  passwordHash varchar
  role varchar [note: 'PLAYER, OWNER, STAFF, ADMIN']
  emailVerifiedAt datetime
  emailVerifyTokenHash varchar [unique]
  emailVerifyExpiresAt datetime
  createdAt datetime
}

Table Session {
  id int [pk, increment]
  tokenHash varchar [unique, note: 'SHA-256 of the cookie token']
  userId int [ref: > User.id]
  expiresAt datetime
  createdAt datetime
}

Table Venue {
  id int [pk, increment]
  ownerId int [ref: > User.id]
  name varchar
  city varchar
  address varchar
  phone varchar
  description varchar
  status varchar [note: 'PENDING, APPROVED, SUSPENDED']
  subscriptionStatus varchar [note: 'TRIAL, ACTIVE, EXPIRED']
  trialEndsAt datetime
  createdAt datetime
}

Table VenuePhoto {
  id int [pk, increment]
  venueId int [ref: > Venue.id]
  fileName varchar [unique]
  createdAt datetime
}

Table VenueStaff {
  venueId int [pk, ref: > Venue.id]
  userId int [pk, ref: > User.id]
}

Table OpeningHours {
  id int [pk, increment]
  venueId int [ref: > Venue.id]
  dayOfWeek int [note: '0 = Sunday ... 6 = Saturday']
  openHour int
  closeHour int
}

Table Pitch {
  id int [pk, increment]
  venueId int [ref: > Venue.id]
  name varchar
  surface varchar [note: 'INDOOR, OUTDOOR']
  playersPerSide int
  priceCents int
  peakPriceCents int
  peakFromHour int
  isActive boolean
}

Table Booking {
  id int [pk, increment]
  pitchId int [ref: > Pitch.id]
  playerId int [ref: > User.id, note: 'empty for walk-ins']
  createdById int [ref: > User.id]
  guestName varchar
  startsAt datetime
  endsAt datetime
  priceCents int
  status varchar [note: 'PENDING, CONFIRMED, CANCELLED, PLAYED, NO_SHOW']
  cancelledAt datetime
  cancelledById int
  cancelReason varchar
  recurringId int [ref: > RecurringBooking.id]
  reminderSentAt datetime
  comingAt datetime
  createdAt datetime
  activeSlot varchar [unique, note: 'pitchId:startsAt, empty when cancelled']
}

Table RecurringBooking {
  id int [pk, increment]
  pitchId int [ref: > Pitch.id]
  teamName varchar
  dayOfWeek int
  startHour int
  startDate datetime
  endDate datetime
  isActive boolean
}

Table SlotBlock {
  id int [pk, increment]
  pitchId int [ref: > Pitch.id]
  startsAt datetime
  endsAt datetime
  reason varchar
}

Table Strike {
  id int [pk, increment]
  playerId int [ref: > User.id]
  bookingId int [ref: > Booking.id]
  reason varchar [note: 'NO_SHOW, LATE_CANCEL']
  points float [note: '1 or 0.5']
  createdAt datetime
}
```
