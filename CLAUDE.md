# FushaGo — rules for Claude

**Read everything in `docs/` before you change anything.** The business rules in `docs/rules-and-flows.md` decide how features work; if a rule is unclear, ask instead of guessing. Respect its "What version 1 will NOT do" list (no online payments, no SMS, no native app).

Built so far: sign-up / sign-in / sign-out with roles, **Flow 1** (player books a pitch) and owner **approve / decline of booking requests** (rule 7) — see `docs/flow-1.md`. **Flow 2** (3-hour reminder, "We're coming", player cancel with ½ strike when late, owner cancel with reason) — see `docs/flow-2.md`. **Flow 3** (owner sign-up at `/owner/signup`, venue set-up at `/owner/venues`, weekly teams, closed times, admin approval at `/admin/venues`, Played / No-show) — see `docs/flow-3.md`. **Integrations** (real email, AI "Describe your game", venue photos) — see `docs/integrations.md`. Admin **Settings** at `/admin`: save the Claude API key.

## Stack
- **Front end:** React 19 + Vite 6 + React Router (JavaScript), in `frontend/`
- **Back end:** Node.js 22 + Express 4 (JavaScript), in `backend/`
- **Database:** SQLite (one file: `backend/prisma/dev.db`, kept out of git) through Prisma 6
- **Auth:** bcryptjs password hashes + httpOnly session cookie (token hashed in the `Session` table)
- **Email:** nodemailer (SMTP); in development everything goes to a test inbox (maildev, http://localhost:1080)
- **AI:** Claude through `@anthropic-ai/sdk`, only in `backend/src/lib/ai.js` + `game-wishes.js`
- **Tests:** Node's built-in test runner + supertest; every test file makes its own temporary database

## Folder layout
```
fushago/
├── CLAUDE.md               ← this file
├── package.json            ← shortcuts: npm start, npm test, npm run phone, npm run lint
├── scripts/                ← setup.js (install, .env, database, ADMIN-LOGIN.md; safe to re-run), dev.js (setup + start both + open /admin)
├── .vscode/tasks.json      ← VS Code runs scripts/dev.js by itself when the folder opens
├── .devcontainer/          ← GitHub Codespaces: runs scripts/setup.js, then start.sh
├── docs/                   ← business, brand, rules, stack, data model, flow-1, flow-2, flow-3, integrations (read first)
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
│       ├── components/     ← Layout (header), RequireRole (protected pages), Status (messages), Skeleton (loading shapes),
│       │                     VenuePhoto (lazy images), AskGame (AI helper), ErrorBoundary
│       └── pages/          ← one file per screen
└── backend/
    ├── .env.example        ← copy to .env (never commit .env)
    ├── prisma/
    │   ├── schema.prisma   ← the data models (source of truth)
    │   ├── migrations/     ← database changes, in order
    │   ├── seed-photos/    ← drawings for the test venues
    │   └── seed.js         ← development test data (npm run seed; admin = admin@fushago.test / Password123!)
    ├── src/
    │   ├── server.js       ← starts the server and the every-minute request check
    │   ├── app.js          ← routes, security settings, error handler
    │   ├── config.js       ← settings from environment variables
    │   ├── db.js           ← shared Prisma connection
    │   ├── middleware/auth.js ← sessions, requireAuth, requireRole
    │   ├── routes/         ← auth, venues (public), bookings (player), ai (player), manage (owner/staff/admin; approve/decline = owner),
    │   │                     owner (OWNER only: venues, photos, hours, pitches, weekly teams, blocks),
    │   │                     admin (ADMIN only: settings, Claude API key, approve venues)
    │   └── lib/            ← rules.js (business rules), slots, time, validate, queue, photo-storage,
    │                         mailer (sends), emails (ALL email texts), email-layout (how they look), game-wishes (the AI feature), errors, ai (getAi(): Claude client),
    │                         expire-requests (every minute: auto-decline unanswered requests),
    │                         reminders (every minute: 3-hour reminder emails),
    │                         recurring (every hour: weekly team bookings), auto-played (every minute)
    └── test/               ← automated tests; endpoints.test.js has one block for EVERY endpoint
```

## Commands
**Run ALL tests, from the main folder (first time: `npm run setup`):**
```bash
npm test
```
Start everything (back end, website, test inbox): `npm start` · On a real phone, same Wi-Fi: `npm run phone` · Code style: `npm run lint`

Easiest: open the folder in VS Code (Node.js 22 installed) and click "Allow" when it asks to run tasks.
Everything installs and starts by itself and http://localhost:5173/admin opens. Same as: `node scripts/dev.js`.

By hand, first time (once):
```bash
cd backend && npm install && cp .env.example .env && npx prisma migrate dev && npm run seed
cd ../frontend && npm install
```
Every day (three terminals):
```bash
cd backend && npm run inbox   # emails: http://localhost:1080
cd backend && npm run dev     # http://localhost:3001/health
cd frontend && npm run dev    # http://localhost:5173
```
Fast version of the website for Lighthouse: `cd frontend && npm run fast` → http://localhost:4173 (the back end must be running)
After changing `backend/prisma/schema.prisma`: `cd backend && npx prisma migrate dev --name what-changed`

## Rules
- Use only the brand colours and fonts from `docs/brand-book.md` (Poppins + Inter; #12A150, #0B1F17, #C8F31D, #F4F7F2).
- Money is stored in euro cents as whole numbers.
- Never commit `.env` or `*.db` files. Secrets go in `.env` only.
- **New endpoint?** Add a block (works + refuses) to `backend/test/endpoints.test.js`, or the tests fail. Never use the real mail service or AI in tests.
- **New page?** Load it with `lazy()` in `App.jsx`, give it a skeleton, and check it at 375, 768 and 1280 px without sideways scrolling.
- **Animations** are short (under 0.3 s) and go in `index.css`; the `prefers-reduced-motion` block at the end turns them off.
- **Emails:** write texts only in `backend/src/lib/emails.js`, in the brand voice.
- The owner is a beginner: keep code simple, add short comments, explain changes in plain words.

## Security rules (keep them when adding features)
- **Every API route is protected by default.** In `backend/src/app.js`, public routes are listed above `app.use('/api', requireAuth)`; anything added below it needs sign-in. Give each protected route a `requireRole(...)`.
- **Check ownership inside the database query** (e.g. `where: { id, playerId: req.user.id }`), not only in the front end. Someone else's data → 404.
- **Enforce business rules in the back end** (`backend/src/lib/rules.js`); front-end checks are only for quick feedback.
- **Sign-up always creates a PLAYER** (`/api/auth/register`); `/api/auth/register-owner` always creates an OWNER. Never read a role from the request body. ADMIN and STAFF accounts are never created by sign-up.
- Never send `passwordHash` or token hashes to the front end (use `publicUser()`). Never send the Claude API key either (only a preview).
- Requests that change data must be JSON (protects against other websites' forms).
- Times: venues use Europe/Belgrade; the database stores UTC. Use `backend/src/lib/time.js`.
- **AI:** send only the player's sentence, never personal details, and check every value it returns. The app must work without it.
- **Photos:** check the first bytes of the file and give it a new random name (`photo-storage.js`).
