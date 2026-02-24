#!/bin/bash

# PersonalFlow Optimized Pre-Commit Hook
# Efficient formal validation before commits (target: under 30 seconds)

set -e

# ANSI color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

start_time=$(date +%s)

timestamp() {
  date +"%H:%M:%S"
}

info() {
  echo -e "${BLUE}[$(timestamp)] ℹ️  $1${NC}"
}

success() {
  echo -e "${GREEN}[$(timestamp)] ✅ $1${NC}"
}

warning() {
  echo -e "${YELLOW}[$(timestamp)] ⚠️  $1${NC}"
}

error() {
  echo -e "${RED}[$(timestamp)] ❌ $1${NC}"
}

info "🚀 Pre-commit validation starting..."

# Get staged files for targeted checks
STAGED_FILES=$(git diff --cached --name-only --diff-filter=ACM)
STAGED_TS_FILES=$(echo "$STAGED_FILES" | grep -E "\.(ts|tsx)$" || true)
STAGED_JSON_FILES=$(echo "$STAGED_FILES" | grep -E "\.(json)$" || true)

# Early exit if no relevant files
if [ -z "$STAGED_TS_FILES" ] && [ -z "$STAGED_JSON_FILES" ]; then
  success "No TypeScript or JSON files staged, pre-commit validation passed"
  exit 0
fi

info "📁 Validating $(echo "$STAGED_FILES" | wc -l) staged files"

# 1. FAIL-FAST: Critical security checks
info "🔒 Security validation..."

# Check for merge conflict markers
if echo "$STAGED_FILES" | xargs grep -l "<<<<<<< HEAD\|>>>>>>> \|=======" 2>/dev/null; then
  error "Merge conflict markers found in staged files"
  echo "Resolve conflicts before committing"
  exit 1
fi

# Check for hardcoded secrets
SECRET_PATTERNS="api[_-]?key\|secret\|password\|token"
if echo "$STAGED_TS_FILES" | xargs grep -l "$SECRET_PATTERNS.*=.*['\"][^'\"]*['\"]" 2>/dev/null; then
  error "Potential hardcoded secrets detected"
  echo "Remove hardcoded credentials before committing"
  exit 1
fi

# Check for PersonalFlow privacy violations
if echo "$STAGED_TS_FILES" | xargs grep -l "console\.log.*personal\|console\.log.*contact\|console\.log.*email" 2>/dev/null; then
  error "Potential personal data logging detected"
  echo "Use logger instead of console.log for sensitive data"
  exit 1
fi

success "Security validation passed"

# 2. Package.json consistency check
if echo "$STAGED_JSON_FILES" | grep -q "package.json"; then
  info "📦 Package.json validation..."

  # Check if package-lock.json needs update
  if [ -f "package-lock.json" ]; then
    if [ "package.json" -nt "package-lock.json" ]; then
      warning "package.json is newer than package-lock.json"
      echo "Consider running 'npm install' to update lock file"
    fi
  fi

  # Validate JSON syntax
  if ! jq empty package.json 2>/dev/null; then
    error "package.json has invalid JSON syntax"
    exit 1
  fi

  success "Package.json validation passed"
fi

# 3. TypeScript compilation check (critical)
if [ -n "$STAGED_TS_FILES" ]; then
  info "🔍 TypeScript compilation check..."

  # Fast check: only run on staged files if possible
  TS_ERRORS=""
  if command -v tsc >/dev/null 2>&1; then
    # Quick syntax validation on staged files
    for file in $STAGED_TS_FILES; do
      if [ -f "$file" ]; then
        if ! tsc --noEmit --skipLibCheck "$file" 2>/dev/null; then
          TS_ERRORS="${TS_ERRORS}$file "
        fi
      fi
    done
  fi

  # Fallback to full typecheck if individual file check failed
  if [ -n "$TS_ERRORS" ] || [ -z "$(command -v tsc)" ]; then
    if ! timeout 20s npm run typecheck >/dev/null 2>&1; then
      error "TypeScript compilation failed"
      echo "Fix TypeScript errors before committing:"
      echo "  npm run typecheck"
      exit 1
    fi
  fi

  success "TypeScript compilation passed"
fi

# 4. Auto-fix formatting and linting (non-blocking)
if [ -n "$STAGED_TS_FILES" ]; then
  info "✨ Auto-fixing lint and format issues..."

  # Auto-fix linting issues
  echo "$STAGED_TS_FILES" | xargs npx eslint --fix --quiet 2>/dev/null || true

  # Auto-format staged files
  echo "$STAGED_TS_FILES" | xargs npx prettier --write 2>/dev/null || true

  # Re-stage the auto-fixed files
  echo "$STAGED_TS_FILES" | xargs git add 2>/dev/null || true

  success "Auto-fix completed"
fi

# 5. Database migration check
if echo "$STAGED_FILES" | grep -q "src/database/migrations"; then
  info "🗄️ Migration validation..."

  # Check migration file naming
  for migration in $(echo "$STAGED_FILES" | grep "src/database/migrations"); do
    if [[ ! "$migration" =~ ^src/database/migrations/[0-9]{14}_.*\.ts$ ]]; then
      warning "Migration file '$migration' doesn't follow naming convention"
      echo "Expected: src/database/migrations/YYYYMMDDHHmmss_description.ts"
    fi
  done

  success "Migration validation passed"
fi

# 6. Import path validation (PersonalFlow specific)
if [ -n "$STAGED_TS_FILES" ]; then
  info "🔗 Import path validation..."

  OLD_IMPORTS_FOUND=false
  for file in $STAGED_TS_FILES; do
    if [ -f "$file" ]; then
      # Check for old service import paths
      if grep -q "from.*\.\./OpikService\|from.*\.\./EmbeddingsService\|from.*\.\./AIService" "$file"; then
        error "Old import paths found in $file"
        echo "Update imports to use new paths:"
        echo "  ../OpikService → ../observability/OpikService"
        echo "  ../EmbeddingsService → ../ai/EmbeddingsService"
        echo "  ../AIService → ../ai/AIService"
        OLD_IMPORTS_FOUND=true
      fi
    fi
  done

  if [ "$OLD_IMPORTS_FOUND" = true ]; then
    exit 1
  fi

  success "Import paths are correct"
fi

# 7. Performance check (non-blocking warnings)
info "⚡ Performance checks..."

# Check for console statements (warning only)
CONSOLE_COUNT=0
for file in $STAGED_TS_FILES; do
  if [ -f "$file" ]; then
    COUNT=$(grep -c "console\.\(log\|error\|warn\)" "$file" 2>/dev/null || echo 0)
    CONSOLE_COUNT=$((CONSOLE_COUNT + COUNT))
  fi
done

if [ $CONSOLE_COUNT -gt 0 ]; then
  warning "Found $CONSOLE_COUNT console statement(s) in staged files"
  echo "💡 Consider using logger instead of console methods"
fi

# Check file sizes
LARGE_FILES=""
for file in $STAGED_TS_FILES; do
  if [ -f "$file" ]; then
    SIZE=$(wc -l < "$file" 2>/dev/null || echo 0)
    if [ "$SIZE" -gt 500 ]; then
      LARGE_FILES="${LARGE_FILES}$file ($SIZE lines) "
    fi
  fi
done

if [ -n "$LARGE_FILES" ]; then
  warning "Large files detected: $LARGE_FILES"
  echo "💡 Consider breaking down large files for maintainability"
fi

# Calculate execution time
end_time=$(date +%s)
duration=$((end_time - start_time))

success "Pre-commit validation completed in ${duration}s"

# Warning if took too long
if [ $duration -gt 30 ]; then
  warning "Pre-commit took ${duration}s (target: <30s)"
  echo "💡 Consider optimizing the validation process"
fi

# Final success message
echo ""
success "🎉 All critical validations passed! Ready to commit."