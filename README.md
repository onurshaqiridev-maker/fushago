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

## Try it in the browser (no installing)
[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/onurshaqiridev-maker/fushago/tree/claude/eloquent-feynman-vl7jqe)

Click the button, then **Create codespace**. After about 2 minutes the website opens in a new tab,
and the file `ADMIN-LOGIN.md` shows the admin email and password for `/admin`.

## Run it on your computer with VS Code (no typing)
1. Install **Node.js 22 LTS** from [nodejs.org](https://nodejs.org) and restart VS Code.
2. Open the `fushago` folder in VS Code. Click **Yes, I trust the authors**, then **Allow** when VS Code asks to run tasks.
3. Wait 1–3 minutes. The website opens at http://localhost:5173/admin and the login is in `ADMIN-LOGIN.md`.

## Run it by hand
Needs Node.js 22+. Or simply: `node scripts/dev.js`

```bash
cd backend && npm install && cp .env.example .env
# fill ADMIN_PASSWORD and SESSION_SECRET in backend/.env, then:
npx prisma migrate dev && npm run seed && npm run dev
```
Back end: http://localhost:3001/health

In a second terminal:
```bash
cd frontend && npm install && npm run dev
```
Website: http://localhost:5173 · Admin: http://localhost:5173/admin
