// Starts FushaGo on your computer: runs the setup, then the back end, the website
// and the test inbox (where you read the emails FushaGo sends),
// and opens http://localhost:5173/admin in your browser.
// VS Code runs this by itself when you open the folder (see .vscode/tasks.json).
// You can also run it yourself with:  node scripts/dev.js
// To try it on a real phone (same Wi-Fi):  npm run phone
// To stop FushaGo: close VS Code, or click in this terminal and press Ctrl+C.
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');
const { setup } = require('./setup');

const ROOT = path.join(__dirname, '..');

// "npm run phone": other devices on your Wi-Fi can open the website too. Only use it on
// a Wi-Fi you trust. The links inside emails then also use your computer's Wi-Fi address.
const forPhone = process.argv.includes('--phone');
let address = 'http://localhost:5173';
if (forPhone) {
  const wifi = Object.values(os.networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal);
  if (wifi) address = `http://${wifi.address}:5173`;
  process.env.FRONTEND_URL = address;
}

try {
  setup();
} catch (error) {
  // A step failed (often: an old FushaGo is still running and blocks the files).
  console.error('\n==============================================================');
  console.error('  ❌ FushaGo could not get ready (see the red error above).');
  console.error('  Easiest fix: restart your computer, then open VS Code again.');
  console.error('==============================================================\n');
  process.exit(1);
}

// Start a long-running program (like "npm run dev") and show its output here.
function start(args, folder) {
  return spawn('npm', args, { cwd: path.join(ROOT, folder), stdio: 'inherit', shell: true });
}

console.log('⚽ Starting the back end (3001), the test inbox (1080) and the website (5173)...\n');
const inbox = start(['run', 'inbox'], 'backend');
const backend = start(['run', 'dev'], 'backend');
const website = start(['run', 'dev', '--', '--open', '/admin', ...(forPhone ? ['--host'] : [])], 'frontend');

// After a few seconds, show one clear link (below the servers' own messages).
setTimeout(() => {
  console.log('\n==============================================================');
  console.log('  ⚽ FushaGo is running. Open the website (Ctrl/Cmd + click):');
  console.log(`     ${address}${forPhone ? '   ← type this on your phone' : ''}`);
  console.log('  👤 Admin page:');
  console.log(`     ${address}/admin`);
  console.log('  📧 Emails that FushaGo sends:');
  console.log('     http://localhost:1080');
  console.log('  Login details: ADMIN-LOGIN.md (file list on the left)');
  console.log('==============================================================\n');
}, 5000);

// When this program stops, stop everything it started too.
function stopAll() {
  inbox.kill();
  backend.kill();
  website.kill();
  process.exit(0);
}
process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);
