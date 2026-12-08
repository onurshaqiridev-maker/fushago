// Gets FushaGo ready to run, on Windows, Mac, Linux or GitHub Codespaces.
// It is safe to run many times: it only does what is still missing.
//
//   1. Installs the back end and website packages
//   2. Makes backend/.env with a random admin password (only if missing)
//   3. Creates the database (sample venues the first time only)
//   4. Makes sure the admin account exists
//   5. Writes ADMIN-LOGIN.md with the admin email + password (not saved to git)
//
// Run it with:  node scripts/setup.js
// (VS Code runs it for you through scripts/dev.js when you open the folder.)
const { execSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BACKEND = path.join(ROOT, 'backend');
const FRONTEND = path.join(ROOT, 'frontend');
const ENV_FILE = path.join(BACKEND, '.env');
const ENV_EXAMPLE = path.join(BACKEND, '.env.example');
const DATABASE_FILE = path.join(BACKEND, 'prisma', 'dev.db');
const LOGIN_FILE = path.join(ROOT, 'ADMIN-LOGIN.md');

// Run a command and show its output, e.g. run('npm install', BACKEND)
function run(command, folder) {
  execSync(command, { cwd: folder, stdio: 'inherit' });
}

function randomPassword() {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'; // no look-alikes (0/O, 1/l)
  let password = '';
  for (let i = 0; i < 16; i++) password += letters[crypto.randomInt(letters.length)];
  return password;
}

// Fill a setting in .env if it is missing or empty. Existing values are never changed.
function fillIfEmpty(envText, name, makeValue) {
  const line = new RegExp(`^${name}=(.*)$`, 'm');
  const found = envText.match(line);
  const current = found ? found[1].trim().replace(/^"|"$/g, '') : '';
  if (current) return envText;
  const newLine = `${name}="${makeValue()}"`;
  return found ? envText.replace(line, newLine) : `${envText.trimEnd()}\n${newLine}\n`;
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
  let envText = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8') : fs.readFileSync(ENV_EXAMPLE, 'utf8');
  envText = fillIfEmpty(envText, 'DATABASE_URL', () => 'file:./dev.db');
  envText = fillIfEmpty(envText, 'ADMIN_EMAIL', () => 'admin@fushago.app');
  envText = fillIfEmpty(envText, 'ADMIN_PASSWORD', randomPassword);
  envText = fillIfEmpty(envText, 'SESSION_SECRET', () => crypto.randomBytes(32).toString('hex'));
  fs.writeFileSync(ENV_FILE, envText);

  console.log('\n🗄️  3/5 Preparing the database...');
  const isNewDatabase = !fs.existsSync(DATABASE_FILE);
  run('npx prisma migrate deploy', BACKEND);
  run('npx prisma generate', BACKEND);

  console.log('\n👤 4/5 Admin account...');
  // First time: add sample venues (this also creates the admin).
  // Later: only update the admin, so your bookings and settings stay.
  run(isNewDatabase ? 'npm run seed' : 'npm run create-admin', BACKEND);

  console.log('\n📦 5/5 Installing the website...');
  run('npm install', FRONTEND);

  // Write the login details into ADMIN-LOGIN.md (listed in .gitignore, never uploaded).
  const dotenv = require(path.join(BACKEND, 'node_modules', 'dotenv'));
  const env = dotenv.parse(fs.readFileSync(ENV_FILE));
  fs.writeFileSync(
    LOGIN_FILE,
    [
      '# FushaGo admin login (this computer / codespace only)',
      '',
      '1. Open the website: **http://localhost:5173/admin**',
      '   (In GitHub Codespaces: click **PORTS** at the bottom, then the globe icon next to **5173**, and add **/admin** to the address.)',
      '2. Log in:',
      `   - **Email:** ${env.ADMIN_EMAIL}`,
      `   - **Password:** ${env.ADMIN_PASSWORD}`,
      '3. On **Cilësimet (Settings)**, paste your Claude API key and click **Ruaj çelësin (Save key)**.',
      '',
      'To change the password: edit ADMIN_PASSWORD in backend/.env and open the folder again.',
      'This file is not saved to GitHub. Do not share it.',
      '',
    ].join('\n')
  );

  console.log('\n✅ Setup finished.');
  console.log('   Admin login details are in the file ADMIN-LOGIN.md (in the file list on the left).\n');
}

// Run it when called directly (node scripts/setup.js). dev.js also uses it.
if (require.main === module) setup();

module.exports = { setup };
