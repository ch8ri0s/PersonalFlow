#!/bin/bash

echo "🧹 Clearing Vite cache and restarting dev server..."

# Clear Vite cache
rm -rf node_modules/.vite

# Clear Electron build cache
rm -rf dist
rm -rf dist-electron

echo "✅ Cache cleared successfully!"
echo "🚀 Starting development server..."

# Start dev server
npm run dev