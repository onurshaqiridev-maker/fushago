# FushaGo — Integrations

Everything FushaGo uses that is not our own code, what it is for, and where its key is set.
**Keys are never in git.** They live in `backend/.env` (ignored by git) or, for the Claude key, in the database (also ignored by git).

| Integration | What for | Where the key is set | If it is down |
|---|---|---|---|
| **Email** (any SMTP service) | Welcome + confirm email, bookings, reminders, cancellations | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` in `backend/.env` | The app keeps working; the email is lost and the terminal says so |
| **Claude AI** (Anthropic) | "Describe your game" on Find a pitch | Admin → Settings (`/admin`), or `ANTHROPIC_API_KEY` in `backend/.env` | A short message; the normal search keeps working |
| **Photo storage** (our own disk) | Venue photos | No key. Folder: `UPLOADS_DIR` in `backend/.env` (empty = `backend/uploads`) | — |
| **WhatsApp share link** | Share a booking with the team | No key: it is a normal `https://wa.me` link | — |

**Not used, on purpose:** online payments and SMS (`rules-and-flows.md`, "What version 1 will NOT do"), and maps (the address is enough for now).

---

## 1. Email

**How it works:** `backend/src/lib/mailer.js` sends with the *nodemailer* package over SMTP, the standard every mail service speaks. All texts are in one file, `backend/src/lib/emails.js`, in the brand voice.

### While you develop: the test inbox
Nothing goes to real people. With `SMTP_HOST` empty, all emails land in a **test inbox** on your own computer (*maildev*). `npm start` opens it for you: **http://localhost:1080**.

### Send real emails
1. Make a free account at a mail service, for example [Brevo](https://www.brevo.com) or [Resend](https://resend.com).
2. Confirm your sender address there. (Resend: you need your own domain to write to other people.)
3. Copy the SMTP settings into `backend/.env`:

```
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_USER=your login from the mail service
SMTP_PASS=your SMTP key
MAIL_FROM="FushaGo <the address you confirmed>"
MAIL_TEST_TO=your own email address
```
4. Restart the back end and sign up on the website. The email arrives in your own mailbox.

`MAIL_TEST_TO` is a **safety switch**: while it is filled in, *every* email goes to that address, with "[for ana@…]" in the subject. Empty it only when real players should get their emails.

### The emails

| Email | To | When |
|---|---|---|
| Welcome + confirm your email | Player, owner | Sign-up, or "send again" |
| You're booked | Player | Booking confirmed |
| Request sent / approved / declined / not answered in time | Player | Rule 7 |
| New booking request | Owner | Rule 7 |
| Reminder with "We're coming" and "Cancel booking" | Player | 3 hours before the game |
| Booking cancelled | Player and owner | The player cancels |
| Sorry, your game is off | Player | The owner cancels |
| You're live | Owner | An admin approves the venue |
| Marked as no-show | Player | Owner or staff taps No-show |

### If the mail service is slow or down
The player doesn't wait: we answer first and send the email in the background. If sending fails, the terminal shows a message and the sign-up or booking is still saved. The player can ask for the confirm email again.

---

## 2. AI: "Describe your game"

**What it does.** A signed-in player types what they want in their own words, in Albanian, English or Macedonian: *"indoor tomorrow evening in Prishtinë, max €30"*. FushaGo answers with up to 6 real free slots, one tap away from booking.

**How it works**
1. The AI turns the sentence into filters: city, days, hours, indoor/outdoor, highest price.
2. Our server checks every value. It never trusts the AI blindly.
3. **Our own database** finds the free slots, with the same rules as the normal search.

So the AI can't invent a slot or a price. The page also shows what the AI understood, so the player notices a mistake.

| | |
|---|---|
| **Model** | `claude-opus-5-6` by Anthropic (change it with `AI_MODEL`) |
| **Code** | `backend/src/lib/game-wishes.js`, `routes/ai.js`, `frontend/src/components/AskGame.jsx` |
| **Endpoint** | `POST /api/ai/find-game`, players only |
| **What we send** | The sentence, our list of cities, and the next 15 days. **Never** a name, email, phone or booking. |
| **Limit** | 20 questions per hour for each player (`AI_RATE_LIMIT`) |
| **Cost** | You pay Anthropic per question. A cheaper model to try: `AI_MODEL=claude-haiku-5-5` |
| **Backup model** | If Claude declines a harmless sentence by mistake, another Claude model answers by itself (`fallbacks` in `game-wishes.js`) |
| **Your data at Anthropic** | This model needs an account with 30-day data retention |

### What the player sees if the AI is slow or down

| What happens | What the player sees |
|---|---|
| It takes a moment | Grey loading shapes |
| After 4 seconds | "Still thinking. In a hurry? Pick a city and a date below." |
| No answer after 10 seconds, the AI is down, or there is no key | "Our AI helper is on the bench right now. Pick a city and a date below, that always works." |
| The sentence isn't about playing | "Tell me when and where you want to play, for example: …" |
| A city we don't have | "We're not in that city yet. You can play in: …" |
| More than 20 questions in an hour | "That was a lot of questions! Try again in an hour, …" |

The normal search is on the same page and never uses the AI, so players can always book.

### Set the key
1. Make a key at [platform.claude.com](https://platform.claude.com) (it needs a little credit).
2. Sign in as admin, open `/admin`, paste the key and tap **Save key**. It works at once.

---

## 3. Venue photos

`backend/src/lib/photo-storage.js` saves photos as files in `backend/uploads/` (not in git). The browser first makes a photo small (at most 1200 pixels). The server accepts only real JPG, PNG and WebP files up to 1 MB, and gives each file a new random name.

**Later, on the internet:** many hosting services empty the disk at every update. Then change only `photo-storage.js` to use a storage service, for example Cloudflare R2.

---

## 4. In the tests

Tests never send a real email and never call the real AI. `setTransportForTests()` and `setAiForTests()` put fakes in their place, so the tests are free, fast and work without internet.
