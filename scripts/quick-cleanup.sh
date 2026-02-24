#!/bin/bash

# PersonalFlow Quick Cleanup Script
# Ultra-fast cleanup for development workflow (target: under 10 seconds)

set -e

# Color codes
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m'

start_time=$(date +%s)

echo -e "${BLUE}⚡ Quick Cleanup Starting...${NC}"

# 1. Smart file cleanup (only in current directory to avoid deep scanning)
find . -maxdepth 2 -type f \( -name "*.backup" -o -name "*.tmp" -o -name ".DS_Store" \) -delete 2>/dev/null || true

# 2. Get staged/modified files for targeted operations
STAGED_TS_FILES=$(git diff --cached --name-only 2>/dev/null | grep -E "\.(ts|tsx)$" || true)
MODIFIED_TS_FILES=$(git diff --name-only 2>/dev/null | grep -E "\.(ts|tsx)$" || true)
ALL_TS_FILES=$(echo -e "$STAGED_TS_FILES\n$MODIFIED_TS_FILES" | sort -u | grep -v "^$" || true)

if [ -z "$ALL_TS_FILES" ]; then
  echo -e "${YELLOW}📁 No TypeScript files changed, skipping checks${NC}"
  echo -e "${GREEN}✅ Quick cleanup complete! ($(( $(date +%s) - start_time ))s)${NC}"
  exit 0
fi

echo "📁 Found $(echo "$ALL_TS_FILES" | wc -l) changed TypeScript files"

# 3. Fast TypeScript check (only changed files if possible)
echo "🔍 TypeScript check..."
if command -v tsc >/dev/null 2>&1; then
  # Quick syntax check on changed files only
  echo "$ALL_TS_FILES" | head -5 | xargs -I {} tsc --noEmit --skipLibCheck {} 2>/dev/null || {
    echo "⚠️  TypeScript issues detected - run 'npm run typecheck' for details"
  }
else
  # Fallback to full check but with timeout
  timeout 15s npm run typecheck:renderer 2>/dev/null || echo "⚠️  TypeScript check timed out"
fi

# 4. Fast lint fix (changed files only)
if [ -n "$ALL_TS_FILES" ]; then
  echo "✨ Auto-fixing lint issues..."
  echo "$ALL_TS_FILES" | xargs npx eslint --fix --quiet 2>/dev/null || true
fi

# 5. Format changed files only
if [ -n "$ALL_TS_FILES" ]; then
  echo "💅 Formatting files..."
  echo "$ALL_TS_FILES" | xargs npx prettier --write 2>/dev/null || true

  # Re-stage formatted files if they were staged
  if [ -n "$STAGED_TS_FILES" ]; then
    echo "$STAGED_TS_FILES" | xargs git add 2>/dev/null || true
  fi
fi

end_time=$(date +%s)
duration=$((end_time - start_time))

echo -e "${GREEN}✅ Quick cleanup complete! (${duration}s)${NC}"

# Warning if it took too long
if [ $duration -gt 10 ]; then
  echo -e "${YELLOW}⏱️  Cleanup took ${duration}s (target: <10s) - consider using 'npm run clean:fast'${NC}"
fi
