#!/usr/bin/env bash
# Runs every time the codespace opens: starts the test inbox, the back end and the website.
cd "$(dirname "$0")/.."

echo "📧 Starting the test inbox (port 1080)..."
(cd backend && npm run inbox) &

echo "⚽ Starting the FushaGo back end (port 3001)..."
(cd backend && npm run dev) &

echo "⚽ Starting the FushaGo website (port 5173)..."
cd frontend && npm run dev
