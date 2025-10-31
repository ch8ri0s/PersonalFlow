#!/bin/bash
# Rebuild and test script

echo "🔴 Killing all dev processes..."
pkill -9 -f "electron|vite" || true
sleep 2

echo "🧹 Cleaning dist-electron..."
rm -rf dist-electron

echo "🔨 Rebuilding electron main process..."
npm run build:electron

if [ $? -eq 0 ]; then
  echo "✅ Build successful!"
  echo ""
  echo "🚀 Starting dev server..."
  npm run dev
else
  echo "❌ Build failed!"
  exit 1
fi
