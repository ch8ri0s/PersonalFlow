#!/bin/bash

# Script to clean up stale git lock files
# This is a utility script that can be run manually when needed

set -e

echo "🔍 Checking for git lock files..."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to check and clean lock files
check_and_clean_lock() {
  local lock_file=$1
  local description=$2

  if [ -f "$lock_file" ]; then
    # Get file age in seconds
    if [ "$(uname)" = "Darwin" ]; then
      # macOS
      file_age=$(($(date +%s) - $(stat -f %m "$lock_file" 2>/dev/null || echo 0)))
    else
      # Linux
      file_age=$(($(date +%s) - $(stat -c %Y "$lock_file" 2>/dev/null || echo 0)))
    fi

    echo -e "${YELLOW}Found: $lock_file ($description)${NC}"
    echo "  Age: ${file_age} seconds"

    # If file is older than 60 seconds, it's likely stale
    if [ "$file_age" -gt 60 ]; then
      echo -e "  ${RED}Status: Stale (older than 60 seconds)${NC}"
      echo -n "  Remove this lock file? (y/n): "
      read -r response
      if [[ "$response" =~ ^[Yy]$ ]]; then
        rm -f "$lock_file"
        echo -e "  ${GREEN}✅ Removed${NC}"
      else
        echo "  Skipped"
      fi
    else
      echo -e "  ${GREEN}Status: Recently created (may be in use)${NC}"
      echo "  ⚠️  This file appears to be actively used. Removing it may interrupt a git operation."
      echo -n "  Force remove anyway? (y/n): "
      read -r response
      if [[ "$response" =~ ^[Yy]$ ]]; then
        rm -f "$lock_file"
        echo -e "  ${GREEN}✅ Removed${NC}"
      else
        echo "  Skipped"
      fi
    fi
    echo ""
  fi
}

# Check for various lock files
check_and_clean_lock ".git/index.lock" "Git index lock"
check_and_clean_lock ".git/HEAD.lock" "Git HEAD lock"
check_and_clean_lock ".git/config.lock" "Git config lock"
check_and_clean_lock ".git/FETCH_HEAD.lock" "Git FETCH_HEAD lock"
check_and_clean_lock ".git/shallow.lock" "Git shallow lock"

# Check for lock files in refs
if [ -d ".git/refs" ]; then
  find .git/refs -name "*.lock" -type f 2>/dev/null | while read -r lock_file; do
    check_and_clean_lock "$lock_file" "Git ref lock"
  done
fi

# Final status
if [ -f ".git/index.lock" ] || [ -f ".git/HEAD.lock" ] || [ -f ".git/config.lock" ]; then
  echo -e "${RED}⚠️  Some lock files still exist. Git operations may be blocked.${NC}"
  exit 1
else
  echo -e "${GREEN}✅ No active git lock files found. Git operations should work normally.${NC}"
fi

# Verify git status can run
echo ""
echo "🔍 Testing git status..."
if git status > /dev/null 2>&1; then
  echo -e "${GREEN}✅ Git is working properly${NC}"
else
  echo -e "${RED}❌ Git is still having issues. Please check for running git processes:${NC}"
  echo "   Run: ps aux | grep git"
  exit 1
fi