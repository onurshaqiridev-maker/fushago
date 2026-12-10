// Starts FushaGo on your computer: runs the setup, then the back end and the website,
// and opens http://localhost:5173/admin in your browser.
// VS Code runs this by itself when you open the folder (see .vscode/tasks.json).
// You can also run it yourself with:  node scripts/dev.js
// To stop FushaGo: close VS Code, or click in this terminal and press Ctrl+C.
const { spawn } = require('child_process');
const path = require('path');
const { setup } = require('./setup');

const ROOT = path.join(__dirname, '..');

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

console.log('⚽ Starting the back end (port 3001) and the website (port 5173)...\n');
const backend = start(['run', 'dev'], 'backend');
const website = start(['run', 'dev', '--', '--open', '/admin'], 'frontend');

// After a few seconds, show one clear link (below the servers' own messages).
setTimeout(() => {
  console.log('\n==============================================================');
  console.log('  ⚽ FushaGo is running. Open the website (Ctrl/Cmd + click):');
  console.log('     http://localhost:5173');
  console.log('  👤 Admin page:');
  console.log('     http://localhost:5173/admin');
  console.log('  Login details: ADMIN-LOGIN.md (file list on the left)');
  console.log('==============================================================\n');
}, 5000);

// When this program stops, stop both servers too.
function stopAll() {
  backend.kill();
  website.kill();
  process.exit(0);
}
process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);
