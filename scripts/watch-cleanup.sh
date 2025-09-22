#!/bin/bash

# PersonalFlow Watch & Cleanup Script
# Automatically runs cleanup when files change during development

# Check if fswatch is installed
if ! command -v fswatch &> /dev/null; then
  echo "fswatch is not installed. Install it with:"
  echo "  brew install fswatch  (macOS)"
  echo "  apt-get install fswatch  (Ubuntu/Debian)"
  exit 1
fi

echo "👀 Watching for file changes..."
echo "Press Ctrl+C to stop"
echo ""

# Function to run cleanup on file change
cleanup_on_change() {
  clear
  echo "📝 File changed: $1"
  echo "🧹 Running quick cleanup..."

  # Run quick cleanup
  ./scripts/quick-cleanup.sh

  echo ""
  echo "👀 Watching for changes..."
}

# Watch src directory for TypeScript changes
fswatch -o src/ --exclude "\.git" --exclude "node_modules" --exclude "\.backup$" | while read f; do
  cleanup_on_change "$f"
done