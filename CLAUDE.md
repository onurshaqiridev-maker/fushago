# FushaGo — rules for Claude

**Read everything in `docs/` before you change anything.** The business rules in `docs/rules-and-flows.md` decide how features work; if a rule is unclear, ask instead of guessing. Respect its "What version 1 will NOT do" list (no online payments, no SMS, no native app).

## Stack
- **Front end:** React 19 + Vite 6 (JavaScript), in `frontend/`
- **Back end:** Node.js 22 + Express 4 (JavaScript), in `backend/`
- **Database:** SQLite (one file: `backend/prisma/dev.db`, kept out of git) through Prisma 6

## Folder layout
```
fushago/
├── CLAUDE.md               ← this file
├── scripts/
│   ├── setup.js            ← install, make backend/.env, database, admin, ADMIN-LOGIN.md (safe to re-run)
│   └── dev.js              ← setup + start back end and website + open /admin
├── .vscode/tasks.json      ← VS Code runs scripts/dev.js by itself when the folder opens
├── .devcontainer/          ← GitHub Codespaces: runs scripts/setup.js, then start.sh
├── docs/                   ← business, brand, rules, stack, data model (read first)
│   └── brand/              ← logo files
├── frontend/               ← React app (the website)
│   ├── public/             ← logo-icon.svg and other static files
│   └── src/
│       ├── App.jsx         ← the list of pages (routes)
│       ├── pages/          ← HomePage.jsx (city + date → venues), VenuePage.jsx (free hours),
│       │                     AdminLoginPage.jsx (/admin), AdminSettingsPage.jsx (/admin/settings: Claude key)
│       ├── components/     ← Header.jsx, DateSelect.jsx (pieces used on several pages)
│       ├── i18n.jsx        ← ALL website text, Albanian + English
│       ├── api.js          ← talks to the back end (/api/...)
│       ├── format.js       ← € prices, hours, dates
│       ├── PitchArt.jsx    ← pitch drawing
│       └── index.css       ← brand colours/fonts and all styles
└── backend/                ← Express server
    ├── prisma/
    │   ├── schema.prisma   ← the data models (source of truth)
    │   ├── migrations/     ← database changes, in order
    │   ├── seed.js         ← made-up sample venues (npm run seed; deletes all data first!)
    │   └── create-admin.js ← makes the admin from ADMIN_EMAIL/ADMIN_PASSWORD in .env (npm run create-admin)
    └── src/
        ├── server.js       ← starts the server, /health
        ├── routes/venues.js← public API: /api/search-options, /api/venues, /api/venues/:id
        ├── routes/admin.js ← admin API: /api/admin/login, /logout, /me, /settings
        ├── auth.js         ← passwords (scrypt) and the signed login cookie (SESSION_SECRET)
        ├── slots.js        ← which hours are free (rules 1, 2, 3, 9, 10, 13)
        ├── time.js         ← dates/hours in venue time (Europe/Belgrade)
        ├── db.js           ← shared Prisma connection
        └── ai.js           ← getAi(): Claude client, key from Admin → Settings (or .env); not used yet
```

## Commands
Easiest: open the folder in VS Code (Node.js 22 installed) and click "Allow" when it asks to run tasks.
Everything installs and starts by itself; the admin login is in ADMIN-LOGIN.md. Same as: `node scripts/dev.js`.
In the browser: GitHub → Code → Codespaces → Create codespace.

By hand, first time (once):
```bash
cd backend && npm install && cp .env.example .env    # then fill ADMIN_PASSWORD + SESSION_SECRET in .env
npx prisma migrate dev && npm run seed                 # seed also creates the admin
cd ../frontend && npm install
```
Every day (two terminals):
```bash
cd backend && npm run dev     # http://localhost:3001/health
cd frontend && npm run dev    # http://localhost:5173
```
After changing `backend/prisma/schema.prisma`: `cd backend && npx prisma migrate dev --name what-changed`

## Rules
- Use only the brand colours and fonts from `docs/brand-book.md` (Poppins + Inter; #12A150, #0B1F17, #C8F31D, #F4F7F2).
- Money is stored in euro cents as whole numbers.
- Never commit `.env` or `*.db` files. Never send secrets (API keys, passwords) to the browser.
- All website text goes in `frontend/src/i18n.jsx`, in both Albanian and English.
- The owner is a beginner: keep code simple, add short comments, explain changes in plain words.
