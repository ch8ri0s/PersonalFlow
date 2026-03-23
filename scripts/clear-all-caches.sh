#!/bin/bash

echo "🧹 Clearing ALL caches for a fresh start..."

# Clear Vite cache
echo "  Clearing Vite cache..."
rm -rf node_modules/.vite

# Clear Tailwind v4 cache
echo "  Clearing Tailwind cache..."
rm -rf node_modules/.cache/tailwindcss-v4

# Clear PostCSS cache
echo "  Clearing PostCSS cache..."
rm -rf node_modules/.cache/postcss

# Clear any other CSS-related caches
echo "  Clearing CSS caches..."
rm -rf .postcssrc.cache
rm -rf .tailwindcss.cache

# Clear dist directories
echo "  Clearing build directories..."
rm -rf dist
rm -rf dist-electron

# Clear Electron cache
echo "  Clearing Electron cache..."
rm -rf ~/Library/Caches/personalflow*
rm -rf ~/Library/Caches/electron*

# Clear model caches (if they exist)
echo "  Clearing model caches..."
rm -rf ~/Library/Application\ Support/personalflow/models
rm -rf ~/Library/Application\ Support/personalflow/vectors

echo "✅ All caches cleared!"
echo ""
echo "🚀 To start fresh, run:"
echo "   npm run dev"
echo ""
echo "💡 The first launch will be slower as caches rebuild,"
echo "   but subsequent launches should be fast."