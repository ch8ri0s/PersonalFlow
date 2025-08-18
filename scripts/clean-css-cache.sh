#!/bin/bash

echo "🧹 Cleaning CSS and Tailwind caches..."

# Clear Vite cache
rm -rf node_modules/.vite

# Clear Tailwind v4 cache
rm -rf node_modules/.cache/tailwindcss-v4

# Clear PostCSS cache
rm -rf node_modules/.cache/postcss

# Clear any other CSS-related caches
rm -rf .postcssrc.cache
rm -rf .tailwindcss.cache

# Clear dist directories
rm -rf dist
rm -rf dist-electron

echo "✅ All CSS caches cleared!"
echo "🚀 Run 'npm run dev' to test performance improvements"