#!/bin/bash

# PersonalFlow Pre-Commit Cleanup
# Ensures code quality before commits

set -e

# ANSI color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

timestamp() {
  date +"%H:%M:%S"
}

info() {
  echo -e "${BLUE}[$(timestamp)] ℹ️  $1${NC}"
}

success() {
  echo -e "${GREEN}[$(timestamp)] ✅ $1${NC}"
}

error() {
  echo -e "${RED}[$(timestamp)] ❌ $1${NC}"
}

info "🚀 Pre-commit Cleanup Starting..."

# Get staged files
STAGED_FILES=$(git diff --cached --name-only --diff-filter=ACM)
STAGED_TS_FILES=$(echo "$STAGED_FILES" | grep -E "\.(ts|tsx)$" || true)

if [ -z "$STAGED_TS_FILES" ]; then
  info "No TypeScript files staged, skipping cleanup"
  exit 0
fi

# 1. Remove any backup files from staging
info "Removing backup files..."
git diff --cached --name-only | grep -E "\.(backup|tmp|swp)$" | xargs git reset HEAD 2>/dev/null || true
success "Backup files removed from staging"

# 2. TypeScript compilation check
info "TypeScript compilation check..."
if npm run typecheck > /dev/null 2>&1; then
  success "TypeScript compilation passed"
else
  error "TypeScript compilation failed"
  echo "Run 'npm run typecheck' to see errors"
  exit 1
fi

# 3. Check for import path issues
info "Checking import paths..."
IMPORT_ISSUES=0

# Check for old service paths
for file in $STAGED_TS_FILES; do
  if [ -f "$file" ]; then
    if grep -q "../OpikService\|../EmbeddingsService\|../AIService\|../secureStorage" "$file"; then
      error "Old import paths found in $file"
      echo "  Update imports to use new paths:"
      echo "  ../OpikService → ../observability/OpikService"
      echo "  ../EmbeddingsService → ../ai/EmbeddingsService"
      echo "  ../AIService → ../ai/AIService"
      echo "  ../secureStorage → ../security/secureStorage"
      IMPORT_ISSUES=1
    fi
  fi
done

if [ $IMPORT_ISSUES -eq 0 ]; then
  success "Import paths are correct"
else
  exit 1
fi

# 4. Auto-fix formatting for staged files
info "Formatting staged files..."
echo "$STAGED_TS_FILES" | xargs npx prettier --write
echo "$STAGED_TS_FILES" | xargs git add
success "Files formatted"

# 5. Check for console.log in staged files
info "Checking for console statements..."
CONSOLE_COUNT=0
for file in $STAGED_TS_FILES; do
  if [ -f "$file" ]; then
    COUNT=$(grep -c "console\.\(log\|error\|warn\)" "$file" 2>/dev/null || echo 0)
    if [ "$COUNT" -gt 0 ]; then
      echo "  ⚠️  $file has $COUNT console statement(s)"
      CONSOLE_COUNT=$((CONSOLE_COUNT + COUNT))
    fi
  fi
done

if [ $CONSOLE_COUNT -gt 0 ]; then
  echo "  💡 Consider using logger instead of console"
fi

# 6. Check for sensitive data
info "Security check..."
SECURITY_ISSUES=0
for file in $STAGED_TS_FILES; do
  if [ -f "$file" ]; then
    # Check for hardcoded API keys or secrets
    if grep -E "(api[_-]?key|secret|password|token)\s*=\s*['\"][^'\"]+['\"]" "$file" > /dev/null 2>&1; then
      error "Possible hardcoded secret in $file"
      SECURITY_ISSUES=1
    fi
  fi
done

if [ $SECURITY_ISSUES -eq 0 ]; then
  success "No security issues found"
else
  echo "  ⚠️  Review the files for hardcoded secrets"
  exit 1
fi

success "Pre-commit cleanup complete!"