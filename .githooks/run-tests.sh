#!/bin/bash
# Quick test runner for Git hooks

set -e

echo "🧪 Running quick tests for Git hook..."

# Run TypeScript checks
echo "📘 TypeScript checks..."
npm run typecheck:main > /dev/null 2>&1
npm run typecheck:renderer > /dev/null 2>&1

# Run ESLint
echo "🔍 ESLint checks..."
npm run lint > /dev/null 2>&1

echo "✅ Quick tests passed!"
