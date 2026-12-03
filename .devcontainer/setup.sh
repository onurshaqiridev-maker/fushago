#!/usr/bin/env bash
# Runs ONCE when the codespace is created.
# Installs everything, makes backend/.env with a new random admin password,
# creates the database with sample venues, and writes ADMIN-LOGIN.md.
set -e
cd "$(dirname "$0")/.."

echo "📦 Installing the back end..."
cd backend
npm install

if [ ! -f .env ]; then
  echo "🔑 Making backend/.env with a new admin password..."
  cp .env.example .env
  PASSWORD=$(node -e "const c=require('crypto');const a='ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';let s='';for(let i=0;i<16;i++)s+=a[c.randomInt(a.length)];console.log(s)")
  SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
  sed -i "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=\"$PASSWORD\"|" .env
  sed -i "s|^SESSION_SECRET=.*|SESSION_SECRET=\"$SECRET\"|" .env
fi

echo "🗄️  Creating the database with sample venues..."
npx prisma migrate deploy
npx prisma generate
npm run seed

echo "📦 Installing the website..."
cd ../frontend
npm install

# Write the login details into a file that opens in the editor (it is not saved to git).
cd ../backend
node -e "
require('dotenv').config();
const lines = [
  '# FushaGo admin login (this codespace only)',
  '',
  '1. Wait until the **FushaGo website** opens in a new browser tab.',
  '   If it does not open: click the **PORTS** tab at the bottom, then the globe icon next to port **5173**.',
  '2. Add **/admin** at the end of the address and press Enter.',
  '3. Log in:',
  '   - **Email:** ' + process.env.ADMIN_EMAIL,
  '   - **Password:** ' + process.env.ADMIN_PASSWORD,
  '4. On **Cilësimet (Settings)**, paste your Claude API key and click **Ruaj çelësin (Save key)**.',
  '',
  'This file is not saved to GitHub. Do not share it.',
];
require('fs').writeFileSync('../ADMIN-LOGIN.md', lines.join('\\n') + '\\n');
"
echo "✅ Setup finished."
