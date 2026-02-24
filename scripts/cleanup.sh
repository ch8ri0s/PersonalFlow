#!/bin/bash

# PersonalFlow Cleanup Script
# Run after any file update to ensure code quality and consistency

set -e  # Exit on error

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Timestamp for logging
timestamp() {
  date +"%H:%M:%S"
}

# Pretty print functions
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

# Track if any step fails
FAILED_STEPS=()
WARNINGS=()

# Function to run a command and track failures
run_step() {
  local step_name="$1"
  local command="$2"
  local allow_failure="${3:-false}"

  info "Running: $step_name"

  if eval "$command"; then
    success "$step_name completed"
    return 0
  else
    if [ "$allow_failure" = "true" ]; then
      warning "$step_name failed (non-critical)"
      WARNINGS+=("$step_name")
      return 0
    else
      error "$step_name failed"
      FAILED_STEPS+=("$step_name")
      return 1
    fi
  fi
}

# Main cleanup process
main() {
  info "🧹 PersonalFlow Cleanup Script Starting..."
  echo ""

  # 1. Remove temporary and backup files
  info "Removing temporary files..."
  find . -type f -name "*.backup" -delete 2>/dev/null || true
  find . -type f -name "*.tmp" -delete 2>/dev/null || true
  find . -type f -name ".DS_Store" -delete 2>/dev/null || true
  find . -type f -name "*.swp" -delete 2>/dev/null || true
  find . -type f -name "*~" -delete 2>/dev/null || true
  success "Temporary files removed"
  echo ""

  # 2. Clean node_modules if package.json changed
  if git diff --name-only HEAD^ HEAD | grep -q "package.json"; then
    info "package.json changed, cleaning node_modules..."
    run_step "Clean install" "rm -rf node_modules package-lock.json && npm install" "true"
    echo ""
  fi

  # 3. TypeScript compilation check
  info "🔍 TypeScript Checks"
  run_step "TypeScript Main" "npm run typecheck:main" "false"
  run_step "TypeScript Renderer" "npm run typecheck:renderer" "false"
  echo ""

  # 4. Linting with auto-fix
  info "🔍 ESLint Checks"
  run_step "ESLint auto-fix" "npm run lint:fix" "true"
  echo ""

  # 5. Format code with Prettier
  info "💅 Code Formatting"
  run_step "Prettier format" "npm run format" "true"
  echo ""

  # 6. Remove unused imports (if ts-prune is available)
  if command -v ts-prune &> /dev/null; then
    info "🔍 Checking for unused exports..."
    run_step "Unused exports check" "npx ts-prune --error" "true"
    echo ""
  fi

  # 7. Check for circular dependencies
  info "🔍 Checking for circular dependencies..."
  if command -v madge &> /dev/null; then
    run_step "Circular dependency check" "npx madge --circular --extensions ts,tsx src/" "true"
  else
    warning "madge not installed, skipping circular dependency check"
    warning "Install with: npm install -g madge"
  fi
  echo ""

  # 8. Rebuild native modules if needed
  if [ -f "src/native" ] || grep -q "better-sqlite3\|node-gyp" package.json; then
    info "🔧 Rebuilding native modules..."
    run_step "Rebuild Electron modules" "npm run rebuild-electron" "true"
    echo ""
  fi

  # 9. Update import paths consistency check
  info "🔍 Checking import path consistency..."

  # Check for old import paths that should be updated
  OLD_IMPORTS=(
    "../OpikService"
    "../EmbeddingsService"
    "../AIService"
    "../secureStorage"
    "../AnalyticsService"
    "../BiometricAuthenticationService"
    "../SyncService"
  )

  FOUND_OLD_IMPORTS=false
  for import in "${OLD_IMPORTS[@]}"; do
    if grep -r "$import" src/ --include="*.ts" --include="*.tsx" 2>/dev/null | grep -v "node_modules" | head -1 > /dev/null; then
      warning "Found old import path: $import"
      FOUND_OLD_IMPORTS=true
    fi
  done

  if [ "$FOUND_OLD_IMPORTS" = false ]; then
    success "All import paths are up to date"
  else
    WARNINGS+=("Old import paths found")
  fi
  echo ""

  # 10. Database migration check
  if [ -d "src/database/migrations" ]; then
    info "🗄️  Checking database migrations..."
    run_step "List pending migrations" "npm run migration:pending" "true"
    echo ""
  fi

  # 11. Test file consistency
  info "🧪 Checking test file coverage..."

  # Count service files without tests
  SERVICE_FILES=$(find src/services -name "*.ts" -not -path "*/node_modules/*" -not -name "*.test.ts" -not -name "*.spec.ts" -not -name "index.ts" | wc -l)
  TEST_FILES=$(find tests -name "*.test.ts" -o -name "*.spec.ts" | wc -l)

  info "Found $SERVICE_FILES service files and $TEST_FILES test files"

  if [ "$TEST_FILES" -lt "$SERVICE_FILES" ]; then
    warning "Test coverage may be incomplete ($TEST_FILES tests for $SERVICE_FILES services)"
    WARNINGS+=("Incomplete test coverage")
  else
    success "Test coverage looks good"
  fi
  echo ""

  # 12. Check for console.log statements (should use logger instead)
  info "🔍 Checking for console.log statements..."
  CONSOLE_LOGS=$(grep -r "console\.\(log\|error\|warn\)" src/ --include="*.ts" --include="*.tsx" 2>/dev/null | grep -v "// eslint-disable" | wc -l)

  if [ "$CONSOLE_LOGS" -gt 0 ]; then
    warning "Found $CONSOLE_LOGS console.log/error/warn statements (should use logger)"
    WARNINGS+=("Console statements found")
  else
    success "No console statements found"
  fi
  echo ""

  # 13. Check for TODO/FIXME comments
  info "📝 Checking for TODO/FIXME comments..."
  TODO_COUNT=$(grep -r "TODO\|FIXME" src/ --include="*.ts" --include="*.tsx" 2>/dev/null | wc -l)

  if [ "$TODO_COUNT" -gt 0 ]; then
    info "Found $TODO_COUNT TODO/FIXME comments"
  else
    success "No TODO/FIXME comments found"
  fi
  echo ""

  # 14. Security audit (quick check)
  info "🔒 Security audit..."
  run_step "NPM audit (high severity only)" "npm audit --audit-level=high" "true"
  echo ""

  # 15. Clean build artifacts
  info "🧹 Cleaning build artifacts..."
  rm -rf dist/ 2>/dev/null || true
  rm -rf out/ 2>/dev/null || true
  rm -rf .next/ 2>/dev/null || true
  rm -rf coverage/ 2>/dev/null || true
  success "Build artifacts cleaned"
  echo ""

  # Summary
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  info "📊 Cleanup Summary"
  echo ""

  if [ ${#FAILED_STEPS[@]} -eq 0 ] && [ ${#WARNINGS[@]} -eq 0 ]; then
    success "✨ All cleanup steps completed successfully!"
  elif [ ${#FAILED_STEPS[@]} -eq 0 ]; then
    success "Cleanup completed with ${#WARNINGS[@]} warnings"
    echo ""
    echo "⚠️  Warnings:"
    for warning in "${WARNINGS[@]}"; do
      echo "  - $warning"
    done
  else
    error "Cleanup completed with ${#FAILED_STEPS[@]} failures"
    echo ""
    echo "❌ Failed steps:"
    for step in "${FAILED_STEPS[@]}"; do
      echo "  - $step"
    done

    if [ ${#WARNINGS[@]} -gt 0 ]; then
      echo ""
      echo "⚠️  Warnings:"
      for warning in "${WARNINGS[@]}"; do
        echo "  - $warning"
      done
    fi

    exit 1
  fi

  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

  # Optional: Run tests if all checks pass
  if [ ${#FAILED_STEPS[@]} -eq 0 ]; then
    echo ""
    read -p "Run tests? (y/n) " -n 1 -r
    echo ""
    if [[ $REPLY =~ ^[Yy]$ ]]; then
      npm test
    fi
  fi
}

# Run main function
main "$@"