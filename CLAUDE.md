# FushaGo — rules for Claude

**Read everything in `docs/` before you change anything.** The business rules in `docs/rules-and-flows.md` decide how features work; if a rule is unclear, ask instead of guessing. Respect its "What version 1 will NOT do" list (no online payments, no SMS, no native app).

Built so far: sign-up / sign-in / sign-out with roles, **Flow 1** (player books a pitch) and owner **approve / decline of booking requests** (rule 7) — see `docs/flow-1.md`. **Flow 2** (3-hour reminder, "We're coming", player cancel with ½ strike when late, owner cancel with reason) — see `docs/flow-2.md`. **Flow 3** (owner sign-up at `/owner/signup`, venue set-up at `/owner/venues`, weekly teams, closed times, admin approval at `/admin/venues`, Played / No-show) — see `docs/flow-3.md`. Admin **Settings** at `/admin`: save the Claude API key (not used by any feature yet).

## Stack
- **Front end:** React 19 + Vite 6 + React Router (JavaScript), in `frontend/`
- **Back end:** Node.js 22 + Express 4 (JavaScript), in `backend/`
- **Database:** SQLite (one file: `backend/prisma/dev.db`, kept out of git) through Prisma 6
- **Auth:** bcryptjs password hashes + httpOnly session cookie (token hashed in the `Session` table)
- **Tests:** Node's built-in test runner + supertest, on a separate `backend/prisma/test.db`

## Folder layout
```
fushago/
├── CLAUDE.md               ← this file
├── scripts/                ← setup.js (install, .env, database, ADMIN-LOGIN.md; safe to re-run), dev.js (setup + start both + open /admin)
├── .vscode/tasks.json      ← VS Code runs scripts/dev.js by itself when the folder opens
├── .devcontainer/          ← GitHub Codespaces: runs scripts/setup.js, then start.sh
├── docs/                   ← business, brand, rules, stack, data model, flow-1, flow-2, flow-3 (read first)
│   └── brand/              ← logo files
├── frontend/               ← React app (the website)
│   ├── public/             ← logo-icon.svg and other static files
│   ├── vite.config.js      ← sends /api/... to the back end (port 3001)
│   └── src/
│       ├── App.jsx         ← all routes and who may open them
│       ├── api.js          ← one helper for every back-end call
│       ├── auth.jsx        ← who is signed in (useAuth)
│       ├── format.js       ← money / date / time (Europe/Belgrade)
│       ├── index.css       ← brand colours, fonts, all styles
│       ├── components/     ← Layout (header), RequireRole (protected pages), Status (loading/errors)
│       └── pages/          ← one file per screen
└── backend/
    ├── .env.example        ← copy to .env (never commit .env)
    ├── prisma/
    │   ├── schema.prisma   ← the data models (source of truth)
    │   ├── migrations/     ← database changes, in order
    │   └── seed.js         ← development test data (npm run seed; admin = admin@fushago.test / Password123!)
    ├── src/
    │   ├── server.js       ← starts the server and the every-minute request check
    │   ├── app.js          ← routes, security settings, error handler
    │   ├── config.js       ← settings from environment variables
    │   ├── db.js           ← shared Prisma connection
    │   ├── middleware/auth.js ← sessions, requireAuth, requireRole
    │   ├── routes/         ← auth, venues (public), bookings (player), manage (owner/staff/admin; approve/decline = owner),
    │   │                     owner (OWNER only: venues, hours, pitches, weekly teams, blocks),
    │   │                     admin (ADMIN only: settings, Claude API key, approve venues)
    │   └── lib/            ← rules.js (business rules), slots, time, validate, mailer, queue, errors, ai (getAi(): Claude client),
    │                         expire-requests (every minute: auto-decline unanswered requests),
    │                         reminders (every minute: 3-hour reminder emails), flow2-emails,
    │                         recurring (every hour: weekly team bookings), auto-played (every minute)
    └── test/               ← automated tests (npm test)
```

## Commands
Easiest: open the folder in VS Code (Node.js 22 installed) and click "Allow" when it asks to run tasks.
Everything installs and starts by itself and http://localhost:5173/admin opens. Same as: `node scripts/dev.js`.

By hand, first time (once):
```bash
cd backend && npm install && cp .env.example .env && npx prisma migrate dev && npm run seed
cd ../frontend && npm install
```
Every day (two terminals):
```bash
cd backend && npm run dev     # http://localhost:3001/health
cd frontend && npm run dev    # http://localhost:5173
```
Tests: `cd backend && npm test` · Lint: `cd frontend && npm run lint`
After changing `backend/prisma/schema.prisma`: `cd backend && npx prisma migrate dev --name what-changed`

## Rules
- Use only the brand colours and fonts from `docs/brand-book.md` (Poppins + Inter; #12A150, #0B1F17, #C8F31D, #F4F7F2).
- Money is stored in euro cents as whole numbers.
- Never commit `.env` or `*.db` files. Secrets go in `.env` only.
- The owner is a beginner: keep code simple, add short comments, explain changes in plain words.

## Security rules (keep them when adding features)
- **Every API route is protected by default.** In `backend/src/app.js`, public routes are listed above `app.use('/api', requireAuth)`; anything added below it needs sign-in. Give each protected route a `requireRole(...)`.
- **Check ownership inside the database query** (e.g. `where: { id, playerId: req.user.id }`), not only in the front end. Someone else's data → 404.
- **Enforce business rules in the back end** (`backend/src/lib/rules.js`); front-end checks are only for quick feedback.
- **Sign-up always creates a PLAYER** (`/api/auth/register`); `/api/auth/register-owner` always creates an OWNER. Never read a role from the request body. ADMIN and STAFF accounts are never created by sign-up.
- Never send `passwordHash` or token hashes to the front end (use `publicUser()`). Never send the Claude API key either (only a preview).
- Requests that change data must be JSON (protects against other websites' forms).
- Times: venues use Europe/Belgrade; the database stores UTC. Use `backend/src/lib/time.js`.
- Emails are printed in the back-end terminal in development (`backend/src/lib/mailer.js`).
