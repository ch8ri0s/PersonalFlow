#!/bin/bash

# OAuth Test Runner Script
# Runs all OAuth-related tests and generates coverage report

set -e

echo "🚀 Starting OAuth Test Suite"
echo "================================"

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Test counters
TOTAL_TESTS=0
PASSED_TESTS=0
FAILED_TESTS=0

# Run unit tests
echo -e "\n${YELLOW}📦 Running OAuth Unit Tests...${NC}"
npm run test:unit -- tests/unit/services/oauth/ --coverage || true
UNIT_RESULT=$?

# Run integration tests
echo -e "\n${YELLOW}🔄 Running OAuth Integration Tests...${NC}"
npm run test:integration -- tests/integration/oauth/ --coverage || true
INTEGRATION_RESULT=$?

# Run E2E tests (only if not in CI)
if [ -z "$CI" ]; then
  echo -e "\n${YELLOW}🎭 Running OAuth E2E Tests...${NC}"
  npm run test:e2e -- tests/e2e/oauth/ || true
  E2E_RESULT=$?
else
  echo -e "\n${YELLOW}⏭️  Skipping E2E tests in CI environment${NC}"
  E2E_RESULT=0
fi

# Generate coverage report
echo -e "\n${YELLOW}📊 Generating Coverage Report...${NC}"
npx vitest run tests/**/oauth/*.test.ts --coverage --reporter=json --outputFile=coverage/oauth-coverage.json 2>/dev/null || true

# Parse coverage results
if [ -f coverage/coverage-final.json ]; then
  COVERAGE=$(node -e "
    const coverage = require('./coverage/coverage-final.json');
    const files = Object.keys(coverage).filter(f => f.includes('oauth'));
    let totalStatements = 0, coveredStatements = 0;
    let totalBranches = 0, coveredBranches = 0;
    let totalFunctions = 0, coveredFunctions = 0;
    let totalLines = 0, coveredLines = 0;

    files.forEach(file => {
      const data = coverage[file];
      totalStatements += data.s ? Object.keys(data.s).length : 0;
      coveredStatements += data.s ? Object.values(data.s).filter(v => v > 0).length : 0;
      totalBranches += data.b ? Object.keys(data.b).length : 0;
      coveredBranches += data.b ? Object.values(data.b).flat().filter(v => v > 0).length : 0;
      totalFunctions += data.f ? Object.keys(data.f).length : 0;
      coveredFunctions += data.f ? Object.values(data.f).filter(v => v > 0).length : 0;
      totalLines += data.l ? Object.keys(data.l).length : 0;
      coveredLines += data.l ? Object.values(data.l).filter(v => v > 0).length : 0;
    });

    const stmtCoverage = totalStatements ? (coveredStatements / totalStatements * 100).toFixed(2) : 0;
    const branchCoverage = totalBranches ? (coveredBranches / totalBranches * 100).toFixed(2) : 0;
    const funcCoverage = totalFunctions ? (coveredFunctions / totalFunctions * 100).toFixed(2) : 0;
    const lineCoverage = totalLines ? (coveredLines / totalLines * 100).toFixed(2) : 0;

    console.log(JSON.stringify({
      statements: stmtCoverage,
      branches: branchCoverage,
      functions: funcCoverage,
      lines: lineCoverage,
      overall: ((parseFloat(stmtCoverage) + parseFloat(branchCoverage) + parseFloat(funcCoverage) + parseFloat(lineCoverage)) / 4).toFixed(2)
    }));
  " 2>/dev/null || echo '{"overall":"0"}')

  OVERALL_COVERAGE=$(echo $COVERAGE | node -e "const data = JSON.parse(require('fs').readFileSync(0, 'utf-8')); console.log(data.overall || 0)")
else
  OVERALL_COVERAGE=0
fi

# Summary
echo -e "\n================================"
echo -e "${GREEN}📈 OAuth Test Summary${NC}"
echo "================================"

# Count test results from test output files if available
if [ -f tests/.test-results.json ]; then
  TOTAL_TESTS=$(node -e "const r = require('./tests/.test-results.json'); console.log(r.numTotalTests || 0)" 2>/dev/null || echo 0)
  PASSED_TESTS=$(node -e "const r = require('./tests/.test-results.json'); console.log(r.numPassedTests || 0)" 2>/dev/null || echo 0)
  FAILED_TESTS=$(node -e "const r = require('./tests/.test-results.json'); console.log(r.numFailedTests || 0)" 2>/dev/null || echo 0)
fi

echo -e "Unit Tests:        ${UNIT_RESULT:-0} failures"
echo -e "Integration Tests: ${INTEGRATION_RESULT:-0} failures"
echo -e "E2E Tests:         ${E2E_RESULT:-0} failures"
echo -e "Coverage:          ${OVERALL_COVERAGE}%"

# Check if we meet 90% coverage target
if [ $(echo "$OVERALL_COVERAGE >= 90" | bc -l 2>/dev/null || echo 0) -eq 1 ]; then
  echo -e "\n${GREEN}✅ Coverage target (90%) achieved!${NC}"
  EXIT_CODE=0
else
  echo -e "\n${RED}❌ Coverage below 90% target${NC}"
  EXIT_CODE=1
fi

# Check for any test failures
if [ $UNIT_RESULT -ne 0 ] || [ $INTEGRATION_RESULT -ne 0 ] || [ $E2E_RESULT -ne 0 ]; then
  echo -e "${RED}❌ Some tests failed${NC}"
  EXIT_CODE=1
fi

echo -e "\n================================"

# Generate HTML coverage report
if [ -f coverage/coverage-final.json ]; then
  echo -e "\n${YELLOW}📄 Generating HTML coverage report...${NC}"
  npx nyc report --reporter=html --temp-dir=coverage --report-dir=coverage/oauth-html
  echo -e "${GREEN}✅ HTML report available at: coverage/oauth-html/index.html${NC}"
fi

exit $EXIT_CODE