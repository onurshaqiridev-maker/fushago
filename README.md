# FushaGo ⚽

**Book a 5-a-side football pitch near you in 30 seconds, with no phone calls and no lost slots.**

FushaGo is a mobile-first web app for players and pitch owners in Kosovo and North Macedonia. Players see free slots and book instantly; owners manage bookings from their phone and stop losing money to no-shows.

## Landing page

![FushaGo landing page on desktop](docs/screenshots/landing-desktop.png)

<p align="center">
  <img src="docs/screenshots/landing-phone.png" alt="FushaGo landing page on a phone" width="300">
</p>

## Docs
| File | What's inside |
|---|---|
| [docs/business.md](docs/business.md) | Parts 1–4: problem, big picture, market, business model and price |
| [docs/brand-book.md](docs/brand-book.md) | Part 5: name, tagline, logo, colours, fonts, tone of voice |
| [docs/brand/](docs/brand/) | Logo files (SVG + PNG) and one-page brand board |
| [docs/rules-and-flows.md](docs/rules-and-flows.md) | Part 6: roles, main flows, business rules, what v1 will NOT do |
| [docs/stack.md](docs/stack.md) | Technologies and why |
| [docs/data-model.md](docs/data-model.md) | What the product stores, with a diagram |
| [docs/flow-1.md](docs/flow-1.md) | Flow 1 (player books a pitch): steps, screens, API, rules, roles |

## What works now
- **Sign up, sign in, sign out**, with email confirmation and four roles (player, owner, staff, admin).
- **Flow 1 — player books a pitch:** choose a city and date → venue → free 1-hour slot → summary → confirm → share in WhatsApp. The owner and staff see the booking. Details: [docs/flow-1.md](docs/flow-1.md).
- **Booking requests (rule 7):** players with 2 strikes send *requests*; the venue owner gets an email and **approves or declines** them under "Requests waiting" on the Venue bookings page. Requests can be made until 2 hours before the start (later slots are grey for these players); the owner must answer by 1 hour before, otherwise the request is declined automatically (no strike for the player).

## Run it with VS Code (no typing)
1. Install **Node.js 22 LTS** from [nodejs.org](https://nodejs.org) and restart VS Code.
2. Open the `fushago` folder in VS Code. Click **Yes, I trust the authors**, then **Allow** when VS Code asks to run tasks.
3. Wait 1–3 minutes. The website opens at http://localhost:5173/admin; the admin login is in `ADMIN-LOGIN.md`.

## Run it
Needs Node.js 22+.

**First time only:**
```bash
cd backend && npm install && cp .env.example .env && npx prisma migrate dev && npm run seed
```
```bash
cd frontend && npm install
```

**Every day**, in two terminals:
```bash
cd backend && npm run dev
```
```bash
cd frontend && npm run dev
```
- Website: http://localhost:5173
- Back end health check: http://localhost:3001/health

**Emails** (confirm-email links, booking confirmations) are not really sent in development: they are **printed in the back-end terminal**. Copy the link from there into the browser.

## Test accounts (local development only)
Created by `npm run seed` (in `backend/`). It **deletes all data** and starts fresh. Password for every account: **`Password123!`**

| Email | Role | Useful for |
|---|---|---|
| `player@fushago.test` | Player | Booking a pitch |
| `player2@fushago.test` | Player | Already has bookings tomorrow (see "Taken" slots, test someone else's data) |
| `strikes@fushago.test` | Player | Has 2 strikes → new bookings become **requests** (pending); one request is already waiting |
| `unverified@fushago.test` | Player | Email not confirmed → can't book |
| `owner@fushago.test` | Owner | Owns *Arena Sport Prishtina* and *Fusha Dardania*; can approve/decline the waiting request |
| `owner2@fushago.test` | Owner | Owns *Tetova Futsal* and two hidden venues (waiting for approval / subscription ended) |
| `staff@fushago.test` | Staff | Works at *Arena Sport Prishtina* (sees requests, can't answer them) |
| `admin@fushago.test` | Admin | Sees bookings of every venue |

## Tests
```bash
cd backend && npm test
```
77 automated tests run on a separate database (`backend/prisma/test.db`). They check sign-in, roles, other people's data, every business rule of Flow 1, and approving/declining requests. Two of them are the most important:
- **Two players book the same slot at the same moment → only one gets it** (rule 2).
- **Requests without sign-in are rejected** with 401.

Check the front-end code style with:
```bash
cd frontend && npm run lint
```

## Security in short
- Passwords are stored only as **bcrypt hashes**.
- Sign-in uses an **httpOnly cookie** with a random token; the database keeps only a hash of it, and sign-out deletes it.
- Every API address needs sign-in **unless it is on the public list** (health, sign-up, sign-in, confirm email, browsing venues).
- Each address also checks the **role**, and queries only load **your own** data.
- Sign-up always creates a **player** — nobody can make themselves an admin.
- Settings and secrets live in `backend/.env`, which is never committed.
