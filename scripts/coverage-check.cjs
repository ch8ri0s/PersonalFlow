#!/usr/bin/env node
/**
 * Coverage threshold checker and reporter
 * Provides detailed coverage analysis and recommendations
 */

const fs = require('fs');
const path = require('path');

// Configuration
const COVERAGE_THRESHOLDS = {
  global: {
    statements: 70,
    branches: 70,
    functions: 70,
    lines: 70
  },
  services: {
    statements: 80,
    branches: 80,
    functions: 80,
    lines: 80
  },
  critical: {
    statements: 90,
    branches: 90,
    functions: 90,
    lines: 90
  }
};

const CRITICAL_FILES = [
  'src/services/DatabaseService.ts',
  'src/services/ContactService.ts',
  'src/services/AnalyticsService.ts',
  'src/services/SettingsService.ts'
];

function loadCoverageData() {
  try {
    const coveragePath = path.join(process.cwd(), 'coverage', 'coverage-summary.json');
    if (!fs.existsSync(coveragePath)) {
      console.error('❌ Coverage file not found. Run `npm run test:coverage` first.');
      process.exit(1);
    }
    
    return JSON.parse(fs.readFileSync(coveragePath, 'utf8'));
  } catch (error) {
    console.error('❌ Failed to load coverage data:', error.message);
    process.exit(1);
  }
}

function checkThresholds(coverage, thresholds, category) {
  const results = {
    passed: true,
    failures: []
  };
  
  const metrics = ['statements', 'branches', 'functions', 'lines'];
  
  metrics.forEach(metric => {
    const actual = coverage[metric].pct;
    const required = thresholds[metric];
    
    if (actual < required) {
      results.passed = false;
      results.failures.push({
        metric,
        actual,
        required,
        diff: required - actual
      });
    }
  });
  
  return results;
}

function analyzeFileCoverage(coverageData) {
  const fileAnalysis = [];
  
  Object.entries(coverageData).forEach(([filePath, coverage]) => {
    if (filePath === 'total') return;
    
    const isCritical = CRITICAL_FILES.some(criticalFile => 
      filePath.includes(criticalFile.replace(/\.ts$/, ''))
    );
    
    const isService = filePath.includes('/services/');
    
    let threshold;
    let category;
    
    if (isCritical) {
      threshold = COVERAGE_THRESHOLDS.critical;
      category = 'Critical';
    } else if (isService) {
      threshold = COVERAGE_THRESHOLDS.services;
      category = 'Service';
    } else {
      threshold = COVERAGE_THRESHOLDS.global;
      category = 'Standard';
    }
    
    const result = checkThresholds(coverage, threshold, category);
    
    fileAnalysis.push({
      filePath: filePath.replace(process.cwd(), '.'),
      category,
      coverage,
      threshold,
      result,
      isCritical,
      isService
    });
  });
  
  return fileAnalysis;
}

function generateReport(coverageData, fileAnalysis) {
  console.log('📊 Coverage Analysis Report');
  console.log('='.repeat(70));
  
  // Overall summary
  const total = coverageData.total;
  console.log('\n🌐 Global Coverage:');
  console.log(`  Statements: ${total.statements.pct}% (${total.statements.covered}/${total.statements.total})`);
  console.log(`  Branches:   ${total.branches.pct}% (${total.branches.covered}/${total.branches.total})`);
  console.log(`  Functions:  ${total.functions.pct}% (${total.functions.covered}/${total.functions.total})`);
  console.log(`  Lines:      ${total.lines.pct}% (${total.lines.covered}/${total.lines.total})`);
  
  // Global threshold check
  const globalResult = checkThresholds(total, COVERAGE_THRESHOLDS.global, 'Global');
  console.log(`\n🎯 Global Threshold (70%): ${globalResult.passed ? '✅ PASSED' : '❌ FAILED'}`);
  
  if (!globalResult.passed) {
    console.log('   Failures:');
    globalResult.failures.forEach(failure => {
      console.log(`   - ${failure.metric}: ${failure.actual}% (need ${failure.diff.toFixed(1)}% more)`);
    });
  }
  
  // Category breakdown
  const categories = {
    'Critical': fileAnalysis.filter(f => f.isCritical),
    'Services': fileAnalysis.filter(f => f.isService && !f.isCritical),
    'Other': fileAnalysis.filter(f => !f.isService && !f.isCritical)
  };
  
  Object.entries(categories).forEach(([categoryName, files]) => {
    if (files.length === 0) return;
    
    console.log(`\n📁 ${categoryName} Files (${files.length}):`);
    
    const passed = files.filter(f => f.result.passed).length;
    const failed = files.length - passed;
    
    console.log(`   Status: ${passed} passed, ${failed} failed`);
    
    if (failed > 0) {
      console.log('   Failing files:');
      files
        .filter(f => !f.result.passed)
        .sort((a, b) => {
          const aWorst = Math.min(...a.result.failures.map(failure => failure.actual));
          const bWorst = Math.min(...b.result.failures.map(failure => failure.actual));
          return aWorst - bWorst;
        })
        .slice(0, 10) // Show worst 10
        .forEach(file => {
          const worstMetric = file.result.failures
            .sort((a, b) => a.actual - b.actual)[0];
          console.log(`     ❌ ${file.filePath}`);
          console.log(`        Worst: ${worstMetric.metric} ${worstMetric.actual}% (need ${worstMetric.diff.toFixed(1)}% more)`);
        });
    }
  });
  
  // Recommendations
  console.log('\n💡 Recommendations:');
  
  const criticalFailures = fileAnalysis.filter(f => f.isCritical && !f.result.passed);
  const serviceFailures = fileAnalysis.filter(f => f.isService && !f.isCritical && !f.result.passed);
  const lowCoverageFiles = fileAnalysis
    .filter(f => f.coverage.lines.pct < 50)
    .sort((a, b) => a.coverage.lines.pct - b.coverage.lines.pct);
  
  if (criticalFailures.length > 0) {
    console.log('   🔴 HIGH PRIORITY: Critical services need immediate attention');
    criticalFailures.forEach(file => {
      console.log(`     - ${file.filePath}: Add comprehensive tests`);
    });
  }
  
  if (serviceFailures.length > 0) {
    console.log('   🟡 MEDIUM PRIORITY: Service layer needs more tests');
    serviceFailures.slice(0, 5).forEach(file => {
      console.log(`     - ${file.filePath}: Focus on edge cases and error handling`);
    });
  }
  
  if (lowCoverageFiles.length > 0) {
    console.log('   🟢 LOW PRIORITY: Files with very low coverage');
    lowCoverageFiles.slice(0, 3).forEach(file => {
      console.log(`     - ${file.filePath}: ${file.coverage.lines.pct}% coverage`);
    });
  }
  
  // Coverage trends (if previous coverage data exists)
  const previousCoveragePath = path.join(process.cwd(), 'coverage', 'previous-coverage.json');
  if (fs.existsSync(previousCoveragePath)) {
    try {
      const previousCoverage = JSON.parse(fs.readFileSync(previousCoveragePath, 'utf8'));
      const currentTotal = total.lines.pct;
      const previousTotal = previousCoverage.total.lines.pct;
      const trend = currentTotal - previousTotal;
      
      console.log('\n📈 Coverage Trend:');
      if (trend > 0) {
        console.log(`   ⬆️ Improved by ${trend.toFixed(2)}% since last run`);
      } else if (trend < 0) {
        console.log(`   ⬇️ Decreased by ${Math.abs(trend).toFixed(2)}% since last run`);
      } else {
        console.log(`   ➡️ No change since last run`);
      }
    } catch (error) {
      // Ignore errors reading previous coverage
    }
  }
  
  // Save current coverage for next comparison
  try {
    fs.writeFileSync(
      path.join(process.cwd(), 'coverage', 'previous-coverage.json'),
      JSON.stringify(coverageData, null, 2)
    );
  } catch (error) {
    // Ignore errors writing previous coverage
  }
  
  console.log('\n' + '='.repeat(70));
  
  return globalResult.passed;
}

function main() {
  const coverageData = loadCoverageData();
  const fileAnalysis = analyzeFileCoverage(coverageData);
  const passed = generateReport(coverageData, fileAnalysis);
  
  if (!passed) {
    console.log('\n❌ Coverage check failed. See recommendations above.');
    process.exit(1);
  }
  
  console.log('\n✅ Coverage check passed!');
  process.exit(0);
}

// Run if called directly
if (require.main === module) {
  main();
}

module.exports = {
  loadCoverageData,
  checkThresholds,
  analyzeFileCoverage,
  generateReport
};
