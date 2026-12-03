// Creates the admin account (or updates its password). Run it with:  npm run create-admin
// It reads ADMIN_EMAIL and ADMIN_PASSWORD from backend/.env.
// To change the admin password: change ADMIN_PASSWORD in .env and run this again.
require('dotenv').config();
const prisma = require('../src/db');
const { hashPassword } = require('../src/auth');

async function createAdmin() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || password.length < 12) {
    console.log('⚠️  No admin created: set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters) in backend/.env');
    return;
  }

  await prisma.user.upsert({
    where: { email },
    update: { role: 'ADMIN', passwordHash: hashPassword(password) },
    create: {
      name: 'FushaGo Admin',
      email,
      phone: '',
      role: 'ADMIN',
      passwordHash: hashPassword(password),
      emailVerifiedAt: new Date(),
    },
  });
  console.log(`✅ Admin ready: ${email} (log in at /admin)`);
}

// Run it when called directly (npm run create-admin). seed.js also uses it.
if (require.main === module) {
  createAdmin()
    .catch((error) => {
      console.error(error);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}

module.exports = { createAdmin };
