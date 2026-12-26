// Gets FushaGo ready to run, on Windows, Mac, Linux or GitHub Codespaces.
// It is safe to run many times: it only does what is still missing.
//
//   1. Installs the back end packages
//   2. Makes backend/.env from .env.example (only if missing)
//   3. Updates the database (adds test data the first time only)
//   4. Installs the website packages
//   5. Writes ADMIN-LOGIN.md with how to sign in as admin (not saved to git)
//
// Run it with:  node scripts/setup.js
// (VS Code runs it for you through scripts/dev.js when you open the folder.)
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BACKEND = path.join(ROOT, 'backend');
const FRONTEND = path.join(ROOT, 'frontend');
const ENV_FILE = path.join(BACKEND, '.env');
const DATABASE_FILE = path.join(BACKEND, 'prisma', 'dev.db');

// Run a command and show its output, e.g. run('npm install', BACKEND)
function run(command, folder) {
  execSync(command, { cwd: folder, stdio: 'inherit' });
}

function setup() {
  // Node.js 22 or newer is needed
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  if (nodeMajor < 22) {
    console.error(`\n❌ FushaGo needs Node.js 22 or newer (you have ${process.versions.node}).`);
    console.error('   Install the LTS version from https://nodejs.org, then restart VS Code.\n');
    process.exit(1);
  }

  console.log('\n📦 1/5 Installing the back end...');
  run('npm install', BACKEND);

  console.log('\n🔑 2/5 Checking backend/.env...');
  if (!fs.existsSync(ENV_FILE)) fs.copyFileSync(path.join(BACKEND, '.env.example'), ENV_FILE);

  console.log('\n🗄️  3/5 Updating the database...');
  const isNewDatabase = !fs.existsSync(DATABASE_FILE);
  run('npx prisma migrate deploy', BACKEND);
  run('npx prisma generate', BACKEND);
  // Test data only the first time, so your bookings and settings (Claude key) stay.
  if (isNewDatabase) run('npm run seed', BACKEND);

  console.log('\n📦 4/5 Installing the website...');
  run('npm install', FRONTEND);

  console.log('\n📝 5/5 Writing ADMIN-LOGIN.md...');
  fs.writeFileSync(
    path.join(ROOT, 'ADMIN-LOGIN.md'),
    [
      '# FushaGo admin login (development test account)',
      '',
      '1. Open **http://localhost:5173/admin**',
      '   (In GitHub Codespaces: click **PORTS** at the bottom, then the globe icon next to **5173**, and add **/admin** to the address.)',
      '2. Sign in:',
      '   - **Email:** admin@fushago.test',
      '   - **Password:** Password123!',
      '3. On **Settings**, paste your Claude API key and click **Save key**.',
      '4. Read the emails FushaGo sends: open **http://localhost:1080** (in Codespaces: PORTS → **1080**).',
      '',
      'This test account comes from backend/prisma/seed.js and only exists on this computer.',
      '',
    ].join('\n')
  );

  console.log('\n✅ Setup finished. Admin login: see ADMIN-LOGIN.md (file list on the left).\n');
}

// Run it when called directly (node scripts/setup.js). dev.js also uses it.
if (require.main === module) setup();

module.exports = { setup };
