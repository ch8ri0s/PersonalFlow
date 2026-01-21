#!/usr/bin/env npx ts-node
/**
 * Test Timing Analysis Script for PersonalFlow CRM
 *
 * Analyzes test execution times to identify slow tests, track performance
 * trends, and optimize test suite execution.
 *
 * Usage:
 *   npx ts-node tests/scripts/analyze-test-timing.ts [options]
 *
 * Options:
 *   --input <file>      Path to test results JSON (default: coverage/results.json)
 *   --threshold <ms>    Slow test threshold in ms (default: 1000)
 *   --top <n>           Show top N slowest tests (default: 20)
 *   --format <type>     Output format: table, json, markdown (default: table)
 *   --compare <file>    Compare with previous results
 *   --output <file>     Write analysis to file
 *   --history           Show historical trends
 *
 * Examples:
 *   npx ts-node tests/scripts/analyze-test-timing.ts
 *   npx ts-node tests/scripts/analyze-test-timing.ts --threshold 500 --top 30
 *   npx ts-node tests/scripts/analyze-test-timing.ts --format markdown --output SLOW_TESTS.md
 *
 * @module analyze-test-timing
 */

import * as fs from 'fs';
import * as path from 'path';

// ============================================================================
// Types
// ============================================================================

interface TestResult {
  name: string;
  fullName: string;
  duration: number;
  status: 'passed' | 'failed' | 'skipped';
  file: string;
  suite?: string;
}

interface SuiteResult {
  name: string;
  file: string;
  duration: number;
  tests: number;
  passed: number;
  failed: number;
  skipped: number;
}

interface TimingAnalysis {
  summary: {
    totalTests: number;
    totalDuration: number;
    averageDuration: number;
    medianDuration: number;
    p90Duration: number;
    p95Duration: number;
    p99Duration: number;
    slowTestCount: number;
    slowTestPercentage: number;
  };
  slowTests: TestResult[];
  slowSuites: SuiteResult[];
  recommendations: string[];
  comparison?: {
    durationChange: number;
    durationChangePercent: number;
    newSlowTests: string[];
    improvedTests: string[];
    regressedTests: string[];
  };
}

interface AnalysisOptions {
  inputFile: string;
  threshold: number;
  top: number;
  format: 'table' | 'json' | 'markdown';
  compareFile?: string;
  outputFile?: string;
  showHistory: boolean;
}

// ============================================================================
// Test Result Parsing
// ============================================================================

interface VitestResult {
  testResults?: Array<{
    name: string;
    assertionResults?: Array<{
      ancestorTitles: string[];
      title: string;
      status: string;
      duration: number;
    }>;
    startTime?: number;
    endTime?: number;
  }>;
  numTotalTests?: number;
  numPassedTests?: number;
  numFailedTests?: number;
  startTime?: number;
}

function parseVitestResults(data: VitestResult): TestResult[] {
  const results: TestResult[] = [];

  if (!data.testResults) {
    return results;
  }

  for (const file of data.testResults) {
    if (!file.assertionResults) continue;

    for (const test of file.assertionResults) {
      results.push({
        name: test.title,
        fullName: [...test.ancestorTitles, test.title].join(' > '),
        duration: test.duration || 0,
        status: test.status as TestResult['status'],
        file: file.name,
        suite: test.ancestorTitles.join(' > '),
      });
    }
  }

  return results;
}

interface JUnitResult {
  testsuites?: {
    testsuite?: Array<{
      $?: { name: string; time: string; tests: string };
      testcase?: Array<{
        $?: { name: string; classname: string; time: string };
        failure?: unknown[];
        skipped?: unknown[];
      }>;
    }>;
  };
}

function parseJUnitResults(data: JUnitResult): TestResult[] {
  const results: TestResult[] = [];

  if (!data.testsuites?.testsuite) {
    return results;
  }

  for (const suite of data.testsuites.testsuite) {
    if (!suite.testcase) continue;

    for (const test of suite.testcase) {
      if (!test.$) continue;

      let status: TestResult['status'] = 'passed';
      if (test.failure && test.failure.length > 0) {
        status = 'failed';
      } else if (test.skipped && test.skipped.length > 0) {
        status = 'skipped';
      }

      results.push({
        name: test.$.name,
        fullName: `${test.$.classname} > ${test.$.name}`,
        duration: parseFloat(test.$.time) * 1000, // Convert to ms
        status,
        file: test.$.classname,
        suite: suite.$?.name,
      });
    }
  }

  return results;
}

function loadTestResults(filePath: string): TestResult[] {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Results file not found: ${filePath}`);
  }

  const content = fs.readFileSync(filePath, 'utf-8');
  const data = JSON.parse(content);

  // Try to detect format and parse accordingly
  if (data.testResults) {
    return parseVitestResults(data);
  } else if (data.testsuites) {
    return parseJUnitResults(data);
  } else if (Array.isArray(data)) {
    // Assume it's already in our format
    return data as TestResult[];
  }

  throw new Error('Unknown test results format');
}

// ============================================================================
// Analysis Functions
// ============================================================================

function calculatePercentile(values: number[], percentile: number): number {
  if (values.length === 0) return 0;

  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil((percentile / 100) * sorted.length) - 1;
  return sorted[Math.max(0, index)];
}

function calculateMedian(values: number[]): number {
  return calculatePercentile(values, 50);
}

function aggregateBySuite(results: TestResult[]): SuiteResult[] {
  const suites = new Map<string, SuiteResult>();

  for (const test of results) {
    const key = test.file;

    if (!suites.has(key)) {
      suites.set(key, {
        name: test.suite || path.basename(test.file),
        file: test.file,
        duration: 0,
        tests: 0,
        passed: 0,
        failed: 0,
        skipped: 0,
      });
    }

    const suite = suites.get(key)!;
    suite.duration += test.duration;
    suite.tests++;

    switch (test.status) {
      case 'passed':
        suite.passed++;
        break;
      case 'failed':
        suite.failed++;
        break;
      case 'skipped':
        suite.skipped++;
        break;
    }
  }

  return Array.from(suites.values()).sort((a, b) => b.duration - a.duration);
}

function generateRecommendations(
  results: TestResult[],
  slowTests: TestResult[],
  threshold: number
): string[] {
  const recommendations: string[] = [];

  // Check for extremely slow tests (> 5x threshold)
  const verySlowTests = slowTests.filter((t) => t.duration > threshold * 5);
  if (verySlowTests.length > 0) {
    recommendations.push(
      `🚨 ${verySlowTests.length} tests are extremely slow (>${threshold * 5}ms). Consider splitting or optimizing:`
    );
    verySlowTests.slice(0, 3).forEach((t) => {
      recommendations.push(`   - ${t.name} (${Math.round(t.duration)}ms)`);
    });
  }

  // Check for slow test percentage
  const slowPercentage = (slowTests.length / results.length) * 100;
  if (slowPercentage > 20) {
    recommendations.push(
      `⚠️ ${slowPercentage.toFixed(1)}% of tests are slow. Consider:`,
      `   - Using beforeAll/afterAll instead of beforeEach/afterEach`,
      `   - Sharing test fixtures across tests`,
      `   - Mocking expensive operations`
    );
  }

  // Check for database-heavy tests
  const dbTests = slowTests.filter(
    (t) =>
      t.fullName.toLowerCase().includes('database') ||
      t.fullName.toLowerCase().includes('repository') ||
      t.fullName.toLowerCase().includes('integration')
  );
  if (dbTests.length > 5) {
    recommendations.push(
      `💾 ${dbTests.length} slow tests appear database-related. Consider:`,
      `   - Using in-memory databases for unit tests`,
      `   - Batching database operations`,
      `   - Using database fixtures instead of fresh data`
    );
  }

  // Check for potentially flaky tests (short tests that failed)
  const shortFailedTests = results.filter(
    (t) => t.status === 'failed' && t.duration < 100
  );
  if (shortFailedTests.length > 0) {
    recommendations.push(
      `🎲 ${shortFailedTests.length} quick tests failed (may be flaky). Check for:`,
      `   - Race conditions`,
      `   - Missing async/await`,
      `   - Timing-dependent assertions`
    );
  }

  // General optimizations
  const totalDuration = results.reduce((sum, t) => sum + t.duration, 0);
  if (totalDuration > 60000) {
    recommendations.push(
      `⏱️ Total test duration is ${(totalDuration / 1000).toFixed(1)}s. To reduce:`,
      `   - Enable parallel test execution`,
      `   - Split large test files`,
      `   - Use test.concurrent for independent tests`
    );
  }

  if (recommendations.length === 0) {
    recommendations.push(
      `✅ Test timing looks healthy! No major optimization needed.`
    );
  }

  return recommendations;
}

function analyzeResults(
  results: TestResult[],
  options: AnalysisOptions,
  previousResults?: TestResult[]
): TimingAnalysis {
  const durations = results.map((r) => r.duration);
  const totalDuration = durations.reduce((sum, d) => sum + d, 0);

  const slowTests = results
    .filter((r) => r.duration >= options.threshold)
    .sort((a, b) => b.duration - a.duration)
    .slice(0, options.top);

  const slowSuites = aggregateBySuite(results)
    .filter((s) => s.duration >= options.threshold)
    .slice(0, options.top);

  const analysis: TimingAnalysis = {
    summary: {
      totalTests: results.length,
      totalDuration,
      averageDuration: totalDuration / results.length,
      medianDuration: calculateMedian(durations),
      p90Duration: calculatePercentile(durations, 90),
      p95Duration: calculatePercentile(durations, 95),
      p99Duration: calculatePercentile(durations, 99),
      slowTestCount: results.filter((r) => r.duration >= options.threshold)
        .length,
      slowTestPercentage:
        (results.filter((r) => r.duration >= options.threshold).length /
          results.length) *
        100,
    },
    slowTests,
    slowSuites,
    recommendations: generateRecommendations(
      results,
      slowTests,
      options.threshold
    ),
  };

  // Compare with previous results if available
  if (previousResults) {
    const prevDurations = previousResults.map((r) => r.duration);
    const prevTotal = prevDurations.reduce((sum, d) => sum + d, 0);

    const prevByName = new Map(previousResults.map((r) => [r.fullName, r]));
    const currByName = new Map(results.map((r) => [r.fullName, r]));

    const newSlowTests: string[] = [];
    const improvedTests: string[] = [];
    const regressedTests: string[] = [];

    for (const [name, curr] of currByName) {
      const prev = prevByName.get(name);
      if (!prev) {
        if (curr.duration >= options.threshold) {
          newSlowTests.push(name);
        }
      } else {
        const change = curr.duration - prev.duration;
        const changePercent = (change / prev.duration) * 100;

        if (changePercent < -20 && prev.duration >= options.threshold) {
          improvedTests.push(`${name} (${changePercent.toFixed(0)}%)`);
        } else if (changePercent > 50 && curr.duration >= options.threshold) {
          regressedTests.push(`${name} (+${changePercent.toFixed(0)}%)`);
        }
      }
    }

    analysis.comparison = {
      durationChange: totalDuration - prevTotal,
      durationChangePercent: ((totalDuration - prevTotal) / prevTotal) * 100,
      newSlowTests,
      improvedTests,
      regressedTests,
    };
  }

  return analysis;
}

// ============================================================================
// Output Formatters
// ============================================================================

function formatTable(analysis: TimingAnalysis): string {
  const lines: string[] = [];

  lines.push('\n📊 TEST TIMING ANALYSIS\n');
  lines.push('═'.repeat(60));

  // Summary
  lines.push('\n📈 Summary\n');
  lines.push(`  Total Tests:     ${analysis.summary.totalTests}`);
  lines.push(
    `  Total Duration:  ${(analysis.summary.totalDuration / 1000).toFixed(2)}s`
  );
  lines.push(
    `  Average:         ${analysis.summary.averageDuration.toFixed(0)}ms`
  );
  lines.push(
    `  Median:          ${analysis.summary.medianDuration.toFixed(0)}ms`
  );
  lines.push(`  P90:             ${analysis.summary.p90Duration.toFixed(0)}ms`);
  lines.push(`  P95:             ${analysis.summary.p95Duration.toFixed(0)}ms`);
  lines.push(`  P99:             ${analysis.summary.p99Duration.toFixed(0)}ms`);
  lines.push(
    `  Slow Tests:      ${analysis.summary.slowTestCount} (${analysis.summary.slowTestPercentage.toFixed(1)}%)`
  );

  // Comparison
  if (analysis.comparison) {
    lines.push('\n📉 Comparison with Previous Run\n');
    const changeSign = analysis.comparison.durationChange >= 0 ? '+' : '';
    lines.push(
      `  Duration Change: ${changeSign}${(analysis.comparison.durationChange / 1000).toFixed(2)}s (${changeSign}${analysis.comparison.durationChangePercent.toFixed(1)}%)`
    );

    if (analysis.comparison.regressedTests.length > 0) {
      lines.push(
        `  ⚠️ Regressed Tests: ${analysis.comparison.regressedTests.length}`
      );
      analysis.comparison.regressedTests.slice(0, 5).forEach((t) => {
        lines.push(`     - ${t}`);
      });
    }

    if (analysis.comparison.improvedTests.length > 0) {
      lines.push(
        `  ✅ Improved Tests: ${analysis.comparison.improvedTests.length}`
      );
      analysis.comparison.improvedTests.slice(0, 5).forEach((t) => {
        lines.push(`     - ${t}`);
      });
    }
  }

  // Slow Tests
  lines.push('\n🐌 Slowest Tests\n');
  lines.push('  Duration   Test Name');
  lines.push('  ' + '─'.repeat(56));

  analysis.slowTests.forEach((test, i) => {
    const duration = `${test.duration.toFixed(0)}ms`.padStart(8);
    const name =
      test.name.length > 45 ? test.name.slice(0, 42) + '...' : test.name;
    lines.push(`  ${duration}   ${i + 1}. ${name}`);
  });

  // Slow Suites
  lines.push('\n📁 Slowest Test Suites\n');
  lines.push('  Duration   Tests   Suite');
  lines.push('  ' + '─'.repeat(56));

  analysis.slowSuites.slice(0, 10).forEach((suite) => {
    const duration = `${(suite.duration / 1000).toFixed(1)}s`.padStart(8);
    const tests = `${suite.tests}`.padStart(5);
    const name =
      suite.name.length > 40 ? suite.name.slice(0, 37) + '...' : suite.name;
    lines.push(`  ${duration}   ${tests}   ${name}`);
  });

  // Recommendations
  lines.push('\n💡 Recommendations\n');
  analysis.recommendations.forEach((rec) => {
    lines.push(`  ${rec}`);
  });

  lines.push('\n' + '═'.repeat(60) + '\n');

  return lines.join('\n');
}

function formatMarkdown(analysis: TimingAnalysis): string {
  const lines: string[] = [];

  lines.push('# Test Timing Analysis\n');
  lines.push(`_Generated: ${new Date().toISOString()}_\n`);

  // Summary
  lines.push('## Summary\n');
  lines.push('| Metric | Value |');
  lines.push('|--------|-------|');
  lines.push(`| Total Tests | ${analysis.summary.totalTests} |`);
  lines.push(
    `| Total Duration | ${(analysis.summary.totalDuration / 1000).toFixed(2)}s |`
  );
  lines.push(`| Average | ${analysis.summary.averageDuration.toFixed(0)}ms |`);
  lines.push(`| Median | ${analysis.summary.medianDuration.toFixed(0)}ms |`);
  lines.push(`| P90 | ${analysis.summary.p90Duration.toFixed(0)}ms |`);
  lines.push(`| P95 | ${analysis.summary.p95Duration.toFixed(0)}ms |`);
  lines.push(`| P99 | ${analysis.summary.p99Duration.toFixed(0)}ms |`);
  lines.push(
    `| Slow Tests | ${analysis.summary.slowTestCount} (${analysis.summary.slowTestPercentage.toFixed(1)}%) |`
  );
  lines.push('');

  // Slow Tests
  lines.push('## Slowest Tests\n');
  lines.push('| # | Duration | Test |');
  lines.push('|---|----------|------|');
  analysis.slowTests.forEach((test, i) => {
    lines.push(`| ${i + 1} | ${test.duration.toFixed(0)}ms | ${test.name} |`);
  });
  lines.push('');

  // Slow Suites
  lines.push('## Slowest Test Suites\n');
  lines.push('| Duration | Tests | Suite |');
  lines.push('|----------|-------|-------|');
  analysis.slowSuites.slice(0, 10).forEach((suite) => {
    lines.push(
      `| ${(suite.duration / 1000).toFixed(1)}s | ${suite.tests} | ${suite.name} |`
    );
  });
  lines.push('');

  // Recommendations
  lines.push('## Recommendations\n');
  analysis.recommendations.forEach((rec) => {
    lines.push(`- ${rec}`);
  });
  lines.push('');

  return lines.join('\n');
}

function formatJson(analysis: TimingAnalysis): string {
  return JSON.stringify(analysis, null, 2);
}

// ============================================================================
// CLI Argument Parsing
// ============================================================================

function parseArgs(): AnalysisOptions {
  const args = process.argv.slice(2);
  const options: AnalysisOptions = {
    inputFile: 'coverage/results.json',
    threshold: 1000,
    top: 20,
    format: 'table',
    showHistory: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    switch (arg) {
      case '--input':
        options.inputFile = args[++i];
        break;
      case '--threshold':
        options.threshold = parseInt(args[++i], 10);
        break;
      case '--top':
        options.top = parseInt(args[++i], 10);
        break;
      case '--format':
        options.format = args[++i] as AnalysisOptions['format'];
        break;
      case '--compare':
        options.compareFile = args[++i];
        break;
      case '--output':
        options.outputFile = args[++i];
        break;
      case '--history':
        options.showHistory = true;
        break;
      case '--help':
        printHelp();
        process.exit(0);
        break;
    }
  }

  return options;
}

function printHelp(): void {
  console.log(`
Test Timing Analysis Script for PersonalFlow CRM

Usage:
  npx ts-node tests/scripts/analyze-test-timing.ts [options]

Options:
  --input <file>      Path to test results JSON (default: coverage/results.json)
  --threshold <ms>    Slow test threshold in ms (default: 1000)
  --top <n>           Show top N slowest tests (default: 20)
  --format <type>     Output format: table, json, markdown (default: table)
  --compare <file>    Compare with previous results
  --output <file>     Write analysis to file
  --history           Show historical trends
  --help              Show this help message

Examples:
  npx ts-node tests/scripts/analyze-test-timing.ts
  npx ts-node tests/scripts/analyze-test-timing.ts --threshold 500 --top 30
  npx ts-node tests/scripts/analyze-test-timing.ts --format markdown --output SLOW_TESTS.md
  npx ts-node tests/scripts/analyze-test-timing.ts --compare previous-results.json
`);
}

// ============================================================================
// Main Entry Point
// ============================================================================

async function main(): Promise<void> {
  try {
    const options = parseArgs();

    console.log(`\nLoading test results from: ${options.inputFile}`);

    const results = loadTestResults(options.inputFile);
    console.log(`Found ${results.length} test results\n`);

    let previousResults: TestResult[] | undefined;
    if (options.compareFile) {
      console.log(`Loading comparison results from: ${options.compareFile}`);
      previousResults = loadTestResults(options.compareFile);
    }

    const analysis = analyzeResults(results, options, previousResults);

    let output: string;
    switch (options.format) {
      case 'json':
        output = formatJson(analysis);
        break;
      case 'markdown':
        output = formatMarkdown(analysis);
        break;
      default:
        output = formatTable(analysis);
    }

    if (options.outputFile) {
      fs.writeFileSync(options.outputFile, output);
      console.log(`Analysis written to: ${options.outputFile}`);
    } else {
      console.log(output);
    }
  } catch (error) {
    console.error('❌ Analysis failed:', error);
    process.exit(1);
  }
}

// Export for programmatic use
export { analyzeResults, TimingAnalysis, AnalysisOptions };

// Run if executed directly
if (require.main === module) {
  main();
}
