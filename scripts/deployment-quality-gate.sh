#!/bin/bash

# PersonalFlow Deployment Quality Gate
# Comprehensive checks before production deployment

set -e

# Color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# Configuration
DEPLOYMENT_ENV=${1:-"staging"}
MAX_BUNDLE_SIZE_MB=100
MIN_TEST_COVERAGE=80
MAX_SECURITY_VULNERABILITIES=0

start_time=$(date +%s)

log() {
    local level=$1
    local message=$2
    local timestamp=$(date '+%H:%M:%S')

    case $level in
        "error") echo -e "${RED}[${timestamp}] ❌ ${message}${NC}" ;;
        "success") echo -e "${GREEN}[${timestamp}] ✅ ${message}${NC}" ;;
        "warning") echo -e "${YELLOW}[${timestamp}] ⚠️  ${message}${NC}" ;;
        "info") echo -e "${BLUE}[${timestamp}] ℹ️  ${message}${NC}" ;;
    esac
}

ERRORS=0
WARNINGS=0

error_count() {
    ERRORS=$((ERRORS + 1))
}

warning_count() {
    WARNINGS=$((WARNINGS + 1))
}

log "info" "🚀 PersonalFlow Deployment Quality Gate for $DEPLOYMENT_ENV"
echo ""

# 1. CRITICAL: TypeScript Compilation
log "info" "🔍 TypeScript Compilation Check"
if npm run typecheck > /dev/null 2>&1; then
    log "success" "TypeScript compilation passed"
else
    log "error" "TypeScript compilation failed - blocking deployment"
    error_count
fi

# 2. CRITICAL: Security Audit
log "info" "🔒 Security Vulnerability Scan"
npm audit --audit-level=moderate --json > audit-results.json 2>/dev/null || true

if [ -s audit-results.json ]; then
    CRITICAL=$(jq -r '.metadata.vulnerabilities.critical // 0' audit-results.json 2>/dev/null || echo "0")
    HIGH=$(jq -r '.metadata.vulnerabilities.high // 0' audit-results.json 2>/dev/null || echo "0")
    MODERATE=$(jq -r '.metadata.vulnerabilities.moderate // 0' audit-results.json 2>/dev/null || echo "0")

    TOTAL_VULNS=$((CRITICAL + HIGH))

    if [ "$TOTAL_VULNS" -gt "$MAX_SECURITY_VULNERABILITIES" ]; then
        log "error" "Security vulnerabilities found: Critical=$CRITICAL, High=$HIGH - blocking deployment"
        error_count
    else
        log "success" "Security audit passed (Critical=$CRITICAL, High=$HIGH, Moderate=$MODERATE)"
    fi

    if [ "$MODERATE" -gt 5 ]; then
        log "warning" "High number of moderate vulnerabilities: $MODERATE"
        warning_count
    fi
else
    log "success" "No security vulnerabilities detected"
fi

rm -f audit-results.json

# 3. CRITICAL: Test Coverage (for production only)
if [ "$DEPLOYMENT_ENV" = "production" ] || [ "$DEPLOYMENT_ENV" = "staging" ]; then
    log "info" "🧪 Test Coverage Analysis"

    if npm run test:coverage > /dev/null 2>&1; then
        if [ -f "coverage/coverage-summary.json" ]; then
            COVERAGE=$(jq -r '.total.lines.pct' coverage/coverage-summary.json 2>/dev/null || echo "0")

            if (( $(echo "$COVERAGE < $MIN_TEST_COVERAGE" | bc -l) )); then
                log "error" "Test coverage too low: ${COVERAGE}% (minimum: ${MIN_TEST_COVERAGE}%) - blocking deployment"
                error_count
            else
                log "success" "Test coverage sufficient: ${COVERAGE}%"
            fi
        else
            log "warning" "Coverage summary not found - cannot verify coverage"
            warning_count
        fi
    else
        log "error" "Test coverage generation failed - blocking deployment"
        error_count
    fi
fi

# 4. DEPLOYMENT-SPECIFIC: Build Size Analysis
log "info" "📦 Build Size Analysis"

# Clean build to get accurate size
npm run build:electron > /dev/null 2>&1

if [ -d "dist-electron" ]; then
    BUNDLE_SIZE_BYTES=$(du -s dist-electron | cut -f1)
    BUNDLE_SIZE_MB=$((BUNDLE_SIZE_BYTES / 1024))

    if [ "$BUNDLE_SIZE_MB" -gt "$MAX_BUNDLE_SIZE_MB" ]; then
        log "error" "Bundle size too large: ${BUNDLE_SIZE_MB}MB (max: ${MAX_BUNDLE_SIZE_MB}MB) - blocking deployment"
        error_count
    else
        log "success" "Bundle size acceptable: ${BUNDLE_SIZE_MB}MB"
    fi

    # Analyze largest files
    log "info" "📊 Bundle composition:"
    find dist-electron -type f -exec du -h {} + | sort -rh | head -5 | while read size file; do
        echo "  $size - $(basename $file)"
    done
else
    log "error" "Build output not found - blocking deployment"
    error_count
fi

# 5. DEPLOYMENT-SPECIFIC: Performance Validation
log "info" "⚡ Performance Validation"

# Check for common performance issues
PERF_ISSUES=0

# Check for large images (>1MB)
LARGE_IMAGES=$(find src/ -type f \( -name "*.png" -o -name "*.jpg" -o -name "*.jpeg" -o -name "*.gif" \) -size +1M 2>/dev/null || true)
if [ -n "$LARGE_IMAGES" ]; then
    log "warning" "Large images found (consider optimization):"
    echo "$LARGE_IMAGES"
    warning_count
fi

# Check for unoptimized imports
UNOPTIMIZED_IMPORTS=$(grep -r "import \* as" src/ --include="*.ts" --include="*.tsx" | wc -l)
if [ "$UNOPTIMIZED_IMPORTS" -gt 5 ]; then
    log "warning" "Many wildcard imports found ($UNOPTIMIZED_IMPORTS) - consider tree-shaking"
    warning_count
fi

log "success" "Performance validation completed"

# 6. CRM-SPECIFIC: Data Migration Validation
log "info" "🗄️  CRM Data Migration Validation"

if [ -d "src/database/migrations" ]; then
    # Check for pending migrations
    PENDING_MIGRATIONS=$(npm run migration:pending 2>/dev/null | grep -v "No pending migrations" | wc -l)

    if [ "$PENDING_MIGRATIONS" -gt 0 ] && [ "$DEPLOYMENT_ENV" = "production" ]; then
        log "error" "Pending database migrations detected - review before production deployment"
        error_count
    elif [ "$PENDING_MIGRATIONS" -gt 0 ]; then
        log "warning" "Pending database migrations detected: $PENDING_MIGRATIONS"
        warning_count
    else
        log "success" "No pending database migrations"
    fi

    # Validate migration syntax
    MIGRATION_SYNTAX_ERRORS=0
    for migration in src/database/migrations/*.ts; do
        if [ -f "$migration" ]; then
            if ! (grep -q "export.*up" "$migration" && grep -q "export.*down" "$migration"); then
                log "error" "Migration syntax error: $(basename $migration)"
                MIGRATION_SYNTAX_ERRORS=$((MIGRATION_SYNTAX_ERRORS + 1))
            fi
        fi
    done

    if [ "$MIGRATION_SYNTAX_ERRORS" -gt 0 ]; then
        log "error" "Migration syntax errors found: $MIGRATION_SYNTAX_ERRORS - blocking deployment"
        error_count
    else
        log "success" "All migrations have valid syntax"
    fi
else
    log "info" "No database migrations directory found"
fi

# 7. PRIVACY-SPECIFIC: Data Compliance Check
log "info" "🔐 Privacy & Compliance Validation"

# Check for potential data leaks in logs
LOG_SENSITIVE_DATA=$(grep -r "console\.log.*\(email\|phone\|ssn\|password\)" src/ --include="*.ts" --include="*.tsx" | wc -l)
if [ "$LOG_SENSITIVE_DATA" -gt 0 ]; then
    log "error" "Potential sensitive data in logs - blocking deployment"
    error_count
else
    log "success" "No sensitive data found in logging statements"
fi

# Check for hardcoded external URLs (should use config)
HARDCODED_URLS=$(grep -r "https\?://" src/ --include="*.ts" --include="*.tsx" | grep -v "localhost\|127.0.0.1\|test\|mock" | wc -l)
if [ "$HARDCODED_URLS" -gt 3 ]; then
    log "warning" "Multiple hardcoded URLs found ($HARDCODED_URLS) - consider using configuration"
    warning_count
else
    log "success" "External URL usage appears reasonable"
fi

# 8. ELECTRON-SPECIFIC: Security Configuration
log "info" "🖥️  Electron Security Validation"

# Check for proper CSP configuration
if [ -f "src/main/main.ts" ]; then
    if ! grep -q "webSecurity.*false" src/main/main.ts; then
        log "success" "Web security not disabled"
    else
        log "error" "Web security disabled - security risk for deployment"
        error_count
    fi

    if grep -q "nodeIntegration.*true" src/main/main.ts; then
        log "error" "Node integration enabled - security risk for deployment"
        error_count
    else
        log "success" "Node integration properly configured"
    fi
else
    log "warning" "Main process file not found - cannot validate Electron security"
    warning_count
fi

# Summary and deployment decision
duration=$(($(date +%s) - start_time))
echo ""
log "info" "═══════════════════════════════════════════════════════════"
log "info" "📊 Deployment Quality Gate Summary ($DEPLOYMENT_ENV)"
log "info" "═══════════════════════════════════════════════════════════"

echo ""
echo "📈 Quality Metrics:"
echo "  • Errors (blocking): $ERRORS"
echo "  • Warnings (non-blocking): $WARNINGS"
echo "  • Execution time: ${duration}s"
echo "  • Bundle size: ${BUNDLE_SIZE_MB:-unknown}MB"
echo "  • Security vulnerabilities: $TOTAL_VULNS critical/high"

echo ""

if [ $ERRORS -eq 0 ]; then
    if [ $WARNINGS -eq 0 ]; then
        log "success" "🚀 DEPLOYMENT APPROVED - All quality gates passed!"
        echo ""
        echo "🎉 PersonalFlow is ready for $DEPLOYMENT_ENV deployment"
    else
        log "success" "🚀 DEPLOYMENT APPROVED - $WARNINGS warning(s) noted"
        echo ""
        echo "⚠️  Address warnings in future iterations"
    fi

    # Generate deployment summary
    echo ""
    echo "📋 Deployment Checklist:"
    echo "  ✅ TypeScript compilation"
    echo "  ✅ Security vulnerabilities"
    echo "  ✅ Bundle size optimization"
    echo "  ✅ Performance validation"
    echo "  ✅ Privacy compliance"
    echo "  ✅ Electron security"

    if [ "$DEPLOYMENT_ENV" = "production" ]; then
        echo ""
        echo "🔥 Production Deployment Ready!"
        echo "📝 Remember to:"
        echo "  • Update release notes"
        echo "  • Notify stakeholders"
        echo "  • Monitor post-deployment metrics"
    fi

    exit 0
else
    log "error" "❌ DEPLOYMENT BLOCKED - $ERRORS critical error(s) found"
    echo ""
    echo "🛑 Cannot proceed with $DEPLOYMENT_ENV deployment"
    echo "📝 Action required:"
    echo "  • Fix all blocking errors"
    echo "  • Re-run quality gate"
    echo "  • Verify all checks pass"

    if [ $WARNINGS -gt 0 ]; then
        echo "  • Address $WARNINGS warning(s) when possible"
    fi

    exit 1
fi