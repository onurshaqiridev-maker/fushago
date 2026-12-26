# FushaGo — Tech stack

| Part | Technology | Why (one sentence) |
|---|---|---|
| **Front end** | **React + Vite** (JavaScript) | React is the most-used way to build web pages, so there is lots of help online, and Vite starts the project in seconds and shows changes instantly. |
| **Back end** | **Node.js + Express** (JavaScript) | Express is the simplest well-known web server for Node.js, and using JavaScript on both sides means learning only one language. |
| **Database** | **SQLite** via **Prisma** | SQLite is just one file in the project (no server to install), and Prisma lets us write the data models in one easy-to-read file and creates the tables for us with migrations. |

| **Sign-in** | **bcryptjs** + session cookie | bcrypt is the best-known way to store passwords safely (slow on purpose, so guessing is hard), and a random token in an httpOnly cookie is simple, and sign-out really ends the session. |
| **Pages** | **React Router** | The standard way to have several pages (and protected pages) in a React app. |
| **Email** | **nodemailer** (+ **maildev** while developing) | Nodemailer sends through any mail service with the same few lines, and maildev is a pretend inbox on your own computer, so no real person gets a test email. |
| **AI** | **Claude** by Anthropic (`@anthropic-ai/sdk`) | It understands a sentence in Albanian or English and gives back clean filters our code can check. |
| **Tests** | **Node test runner** + **supertest** | The test runner is built into Node.js, and supertest calls the Express app directly without opening a browser. |

Other small helpers: `@fontsource/poppins` and `@fontsource/inter` (the brand fonts, served by our own website), `cookie-parser` (reads cookies), `express-rate-limit` (slows down password guessing).

Versions used: Node.js 22, React 19, Vite 6, Express 4, Prisma 6, React Router 8.
