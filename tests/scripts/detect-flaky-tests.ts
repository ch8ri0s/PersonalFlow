#!/usr/bin/env npx ts-node
/**
 * Flaky Test Detection Script for PersonalFlow CRM
 *
 * Identifies flaky tests by running them multiple times and analyzing
 * pass/fail patterns. Helps maintain test suite reliability.
 *
 * Usage:
 *   npx ts-node tests/scripts/detect-flaky-tests.ts [options]
 *
 * Options:
 *   --pattern <glob>    Test file pattern (default: all tests)
 *   --runs <n>          Number of runs per test (default: 5)
 *   --threshold <n>     Min failures to mark as flaky (default: 1)
 *   --parallel          Run tests in parallel
 *   --output <file>     Write report to file
 *   --format <type>     Output format: table, json, markdown (default: table)
 *   --quarantine        Add flaky tests to quarantine list
 *
 * Examples:
 *   npx ts-node tests/scripts/detect-flaky-tests.ts --runs 10
 *   npx ts-node tests/scripts/detect-flaky-tests.ts --pattern "tests/unit/*.test.ts"
 *   npx ts-node tests/scripts/detect-flaky-tests.ts --quarantine --output FLAKY_TESTS.md
 *
 * @module detect-flaky-tests
 */

import { execSync, spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

// ============================================================================
// Types
// ============================================================================

interface TestRun {
  runNumber: number;
  passed: boolean;
  duration: number;
  error?: string;
}

interface TestAnalysis {
  name: string;
  file: string;
  runs: TestRun[];
  passCount: number;
  failCount: number;
  passRate: number;
  isFlaky: boolean;
  avgDuration: number;
  durationVariance: number;
  commonErrors: string[];
}

interface FlakyTestReport {
  timestamp: string;
  configuration: {
    runs: number;
    threshold: number;
    pattern: string;
  };
  summary: {
    totalTests: number;
    flakyTests: number;
    flakyPercentage: number;
    totalRuns: number;
    totalDuration: number;
  };
  flakyTests: TestAnalysis[];
  recommendations: string[];
}

interface DetectionOptions {
  pattern: string;
  runs: number;
  threshold: number;
  parallel: boolean;
  outputFile?: string;
  format: 'table' | 'json' | 'markdown';
  quarantine: boolean;
}

// ============================================================================
// Test Discovery
// ============================================================================

function discoverTests(pattern: string): string[] {
  try {
    // Use vitest to list tests
    const result = execSync(
      `npx vitest list --reporter=json ${pattern} 2>/dev/null`,
      { encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 }
    );

    const data = JSON.parse(result);
    return data.map((t: { name: string }) => t.name);
  } catch {
    // Fallback: find test files manually
    const glob = require('glob');
    const testPattern = pattern || 'tests/**/*.{test,spec}.{ts,tsx}';
    return glob.sync(testPattern);
  }
}

// ============================================================================
// Test Execution
// ============================================================================

interface RunResult {
  passed: boolean;
  duration: number;
  error?: string;
}

async function runTest(
  testFile: string,
  testName?: string
): Promise<RunResult> {
  return new Promise((resolve) => {
    const startTime = Date.now();
    const args = ['vitest', 'run', testFile, '--reporter=json'];

    if (testName) {
      args.push('-t', testName);
    }

    const child = spawn('npx', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: true,
    });

    let stdout = '';
    let stderr = '';

    child.stdout?.on('data', (data) => {
      stdout += data.toString();
    });

    child.stderr?.on('data', (data) => {
      stderr += data.toString();
    });

    child.on('close', (code) => {
      const duration = Date.now() - startTime;

      if (code === 0) {
        resolve({ passed: true, duration });
      } else {
        // Extract error message
        let error = 'Unknown error';
        try {
          const result = JSON.parse(stdout);
          if (result.testResults?.[0]?.assertionResults?.[0]?.failureMessages) {
            error =
              result.testResults[0].assertionResults[0].failureMessages[0];
          }
        } catch {
          error = stderr.slice(0, 500);
        }

        resolve({ passed: false, duration, error });
      }
    });

    child.on('error', (err) => {
      resolve({
        passed: false,
        duration: Date.now() - startTime,
        error: err.message,
      });
    });
  });
}

async function runTestMultipleTimes(
  testFile: string,
  runs: number,
  onProgress?: (run: number, total: number) => void
): Promise<TestRun[]> {
  const results: TestRun[] = [];

  for (let i = 0; i < runs; i++) {
    if (onProgress) {
      onProgress(i + 1, runs);
    }

    const result = await runTest(testFile);
    results.push({
      runNumber: i + 1,
      passed: result.passed,
      duration: result.duration,
      error: result.error,
    });
  }

  return results;
}

// ============================================================================
// Analysis Functions
// ============================================================================

function analyzeTestRuns(
  testFile: string,
  runs: TestRun[],
  threshold: number
): TestAnalysis {
  const passCount = runs.filter((r) => r.passed).length;
  const failCount = runs.length - passCount;
  const passRate = (passCount / runs.length) * 100;

  const durations = runs.map((r) => r.duration);
  const avgDuration = durations.reduce((a, b) => a + b, 0) / durations.length;

  // Calculate duration variance
  const variance =
    durations.reduce((sum, d) => sum + Math.pow(d - avgDuration, 2), 0) /
    durations.length;
  const durationVariance = Math.sqrt(variance) / avgDuration;

  // Extract common errors
  const errors = runs.filter((r) => r.error).map((r) => r.error!);
  const errorCounts = new Map<string, number>();
  errors.forEach((e) => {
    const normalized = e.slice(0, 100);
    errorCounts.set(normalized, (errorCounts.get(normalized) || 0) + 1);
  });

  const commonErrors = Array.from(errorCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([error]) => error);

  return {
    name: path.basename(testFile),
    file: testFile,
    runs,
    passCount,
    failCount,
    passRate,
    isFlaky: failCount >= threshold && passCount > 0,
    avgDuration,
    durationVariance,
    commonErrors,
  };
}

function generateRecommendations(flakyTests: TestAnalysis[]): string[] {
  const recommendations: string[] = [];

  if (flakyTests.length === 0) {
    recommendations.push(
      '✅ No flaky tests detected! Your test suite is stable.'
    );
    return recommendations;
  }

  // Categorize flaky tests
  const timingFlaky = flakyTests.filter((t) => t.durationVariance > 0.5);
  const highVariance = flakyTests.filter((t) => t.passRate < 50);

  if (timingFlaky.length > 0) {
    recommendations.push(
      `⏱️ ${timingFlaky.length} tests have high timing variance. Consider:`,
      `   - Adding explicit waits for async operations`,
      `   - Increasing timeouts for slow operations`,
      `   - Using waitFor/waitForElement instead of fixed delays`
    );
  }

  if (highVariance.length > 0) {
    recommendations.push(
      `🎲 ${highVariance.length} tests fail more than 50% of the time. Check for:`,
      `   - Race conditions in test setup`,
      `   - Shared state between tests`,
      `   - External dependencies (network, database)`
    );
  }

  // Common patterns
  const asyncIssues = flakyTests.filter((t) =>
    t.commonErrors.some(
      (e) =>
        e.includes('timeout') || e.includes('async') || e.includes('Promise')
    )
  );

  if (asyncIssues.length > 0) {
    recommendations.push(
      `⚡ ${asyncIssues.length} tests have async-related failures:`,
      `   - Ensure all promises are awaited`,
      `   - Check for missing act() wrappers in React tests`,
      `   - Consider using testing-library's waitFor utilities`
    );
  }

  recommendations.push(
    '',
    '📋 General recommendations:',
    '   - Run flaky tests in isolation to identify dependencies',
    '   - Add retry logic for tests with external dependencies',
    '   - Consider quarantining flaky tests until fixed',
    '   - Monitor flaky test trends over time'
  );

  return recommendations;
}

// ============================================================================
// Quarantine Management
// ============================================================================

const QUARANTINE_FILE = 'tests/quarantine.json';

interface QuarantineEntry {
  file: string;
  reason: string;
  addedAt: string;
  passRate: number;
}

function loadQuarantine(): QuarantineEntry[] {
  try {
    const content = fs.readFileSync(QUARANTINE_FILE, 'utf-8');
    return JSON.parse(content);
  } catch {
    return [];
  }
}

function saveQuarantine(entries: QuarantineEntry[]): void {
  fs.writeFileSync(QUARANTINE_FILE, JSON.stringify(entries, null, 2));
}

function updateQuarantine(flakyTests: TestAnalysis[]): void {
  const existing = loadQuarantine();
  const existingFiles = new Set(existing.map((e) => e.file));

  const newEntries = flakyTests
    .filter((t) => !existingFiles.has(t.file))
    .map((t) => ({
      file: t.file,
      reason: `Flaky: ${t.passRate.toFixed(0)}% pass rate, ${t.failCount}/${t.runs.length} failures`,
      addedAt: new Date().toISOString(),
      passRate: t.passRate,
    }));

  if (newEntries.length > 0) {
    saveQuarantine([...existing, ...newEntries]);
    console.log(`\n📦 Added ${newEntries.length} tests to quarantine`);
  }
}

// ============================================================================
// Output Formatters
// ============================================================================

function formatTable(report: FlakyTestReport): string {
  const lines: string[] = [];

  lines.push('\n🔍 FLAKY TEST DETECTION REPORT\n');
  lines.push('═'.repeat(70));

  // Configuration
  lines.push('\n⚙️ Configuration\n');
  lines.push(`  Pattern:   ${report.configuration.pattern || 'all tests'}`);
  lines.push(`  Runs:      ${report.configuration.runs} per test`);
  lines.push(`  Threshold: ${report.configuration.threshold} failure(s)`);

  // Summary
  lines.push('\n📊 Summary\n');
  lines.push(`  Total Tests:     ${report.summary.totalTests}`);
  lines.push(`  Flaky Tests:     ${report.summary.flakyTests}`);
  lines.push(
    `  Flaky Rate:      ${report.summary.flakyPercentage.toFixed(1)}%`
  );
  lines.push(`  Total Runs:      ${report.summary.totalRuns}`);
  lines.push(
    `  Total Duration:  ${(report.summary.totalDuration / 1000).toFixed(1)}s`
  );

  // Flaky Tests
  if (report.flakyTests.length > 0) {
    lines.push('\n🎲 Flaky Tests\n');
    lines.push('  Pass Rate  Failures  Test File');
    lines.push('  ' + '─'.repeat(66));

    report.flakyTests.forEach((test) => {
      const passRate = `${test.passRate.toFixed(0)}%`.padStart(8);
      const failures = `${test.failCount}/${test.runs.length}`.padStart(8);
      const name =
        test.name.length > 45 ? test.name.slice(0, 42) + '...' : test.name;
      lines.push(`  ${passRate}  ${failures}  ${name}`);

      if (test.commonErrors.length > 0) {
        lines.push(
          `             Error: ${test.commonErrors[0].slice(0, 50)}...`
        );
      }
    });
  }

  // Recommendations
  lines.push('\n💡 Recommendations\n');
  report.recommendations.forEach((rec) => {
    lines.push(`  ${rec}`);
  });

  lines.push('\n' + '═'.repeat(70) + '\n');

  return lines.join('\n');
}

function formatMarkdown(report: FlakyTestReport): string {
  const lines: string[] = [];

  lines.push('# Flaky Test Detection Report\n');
  lines.push(`_Generated: ${report.timestamp}_\n`);

  // Configuration
  lines.push('## Configuration\n');
  lines.push(`- Pattern: \`${report.configuration.pattern || 'all tests'}\``);
  lines.push(`- Runs per test: ${report.configuration.runs}`);
  lines.push(`- Failure threshold: ${report.configuration.threshold}\n`);

  // Summary
  lines.push('## Summary\n');
  lines.push('| Metric | Value |');
  lines.push('|--------|-------|');
  lines.push(`| Total Tests | ${report.summary.totalTests} |`);
  lines.push(`| Flaky Tests | ${report.summary.flakyTests} |`);
  lines.push(`| Flaky Rate | ${report.summary.flakyPercentage.toFixed(1)}% |`);
  lines.push(`| Total Runs | ${report.summary.totalRuns} |`);
  lines.push(
    `| Total Duration | ${(report.summary.totalDuration / 1000).toFixed(1)}s |\n`
  );

  // Flaky Tests
  if (report.flakyTests.length > 0) {
    lines.push('## Flaky Tests\n');
    lines.push('| Pass Rate | Failures | Test |');
    lines.push('|-----------|----------|------|');

    report.flakyTests.forEach((test) => {
      lines.push(
        `| ${test.passRate.toFixed(0)}% | ${test.failCount}/${test.runs.length} | \`${test.name}\` |`
      );
    });
    lines.push('');

    // Error details
    lines.push('### Error Details\n');
    report.flakyTests.forEach((test) => {
      if (test.commonErrors.length > 0) {
        lines.push(`#### ${test.name}\n`);
        lines.push('```');
        lines.push(test.commonErrors[0]);
        lines.push('```\n');
      }
    });
  }

  // Recommendations
  lines.push('## Recommendations\n');
  report.recommendations.forEach((rec) => {
    if (rec.startsWith('   ')) {
      lines.push(`  ${rec.trim()}`);
    } else {
      lines.push(`- ${rec}`);
    }
  });
  lines.push('');

  return lines.join('\n');
}

function formatJson(report: FlakyTestReport): string {
  return JSON.stringify(report, null, 2);
}

// ============================================================================
// CLI Argument Parsing
// ============================================================================

function parseArgs(): DetectionOptions {
  const args = process.argv.slice(2);
  const options: DetectionOptions = {
    pattern: '',
    runs: 5,
    threshold: 1,
    parallel: false,
    format: 'table',
    quarantine: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    switch (arg) {
      case '--pattern':
        options.pattern = args[++i];
        break;
      case '--runs':
        options.runs = parseInt(args[++i], 10);
        break;
      case '--threshold':
        options.threshold = parseInt(args[++i], 10);
        break;
      case '--parallel':
        options.parallel = true;
        break;
      case '--output':
        options.outputFile = args[++i];
        break;
      case '--format':
        options.format = args[++i] as DetectionOptions['format'];
        break;
      case '--quarantine':
        options.quarantine = true;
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
Flaky Test Detection Script for PersonalFlow CRM

Usage:
  npx ts-node tests/scripts/detect-flaky-tests.ts [options]

Options:
  --pattern <glob>    Test file pattern (default: all tests)
  --runs <n>          Number of runs per test (default: 5)
  --threshold <n>     Min failures to mark as flaky (default: 1)
  --parallel          Run tests in parallel
  --output <file>     Write report to file
  --format <type>     Output format: table, json, markdown (default: table)
  --quarantine        Add flaky tests to quarantine list
  --help              Show this help message

Examples:
  npx ts-node tests/scripts/detect-flaky-tests.ts --runs 10
  npx ts-node tests/scripts/detect-flaky-tests.ts --pattern "tests/unit/**/*.test.ts"
  npx ts-node tests/scripts/detect-flaky-tests.ts --quarantine --output FLAKY_TESTS.md
`);
}

// ============================================================================
// Main Entry Point
// ============================================================================

async function main(): Promise<void> {
  try {
    const options = parseArgs();

    console.log('\n🔍 Flaky Test Detection\n');
    console.log(`Configuration:`);
    console.log(`  Pattern:   ${options.pattern || 'all tests'}`);
    console.log(`  Runs:      ${options.runs}`);
    console.log(`  Threshold: ${options.threshold}`);
    console.log('');

    // Discover tests
    console.log('📋 Discovering tests...');
    const testFiles = discoverTests(options.pattern);
    console.log(`   Found ${testFiles.length} test files\n`);

    if (testFiles.length === 0) {
      console.log('No tests found matching the pattern.');
      return;
    }

    // Run tests multiple times
    const analyses: TestAnalysis[] = [];
    let totalDuration = 0;

    for (let i = 0; i < testFiles.length; i++) {
      const file = testFiles[i];
      process.stdout.write(
        `\r🔄 Testing ${i + 1}/${testFiles.length}: ${path.basename(file)}...`
      );

      const runs = await runTestMultipleTimes(file, options.runs);
      const analysis = analyzeTestRuns(file, runs, options.threshold);
      analyses.push(analysis);
      totalDuration += runs.reduce((sum, r) => sum + r.duration, 0);
    }

    console.log('\n');

    // Filter flaky tests
    const flakyTests = analyses.filter((a) => a.isFlaky);

    // Generate report
    const report: FlakyTestReport = {
      timestamp: new Date().toISOString(),
      configuration: {
        runs: options.runs,
        threshold: options.threshold,
        pattern: options.pattern,
      },
      summary: {
        totalTests: analyses.length,
        flakyTests: flakyTests.length,
        flakyPercentage: (flakyTests.length / analyses.length) * 100,
        totalRuns: analyses.length * options.runs,
        totalDuration,
      },
      flakyTests: flakyTests.sort((a, b) => a.passRate - b.passRate),
      recommendations: generateRecommendations(flakyTests),
    };

    // Output report
    let output: string;
    switch (options.format) {
      case 'json':
        output = formatJson(report);
        break;
      case 'markdown':
        output = formatMarkdown(report);
        break;
      default:
        output = formatTable(report);
    }

    if (options.outputFile) {
      fs.writeFileSync(options.outputFile, output);
      console.log(`Report written to: ${options.outputFile}`);
    } else {
      console.log(output);
    }

    // Update quarantine if requested
    if (options.quarantine && flakyTests.length > 0) {
      updateQuarantine(flakyTests);
    }

    // Exit with error code if flaky tests found
    if (flakyTests.length > 0) {
      process.exit(1);
    }
  } catch (error) {
    console.error('❌ Detection failed:', error);
    process.exit(1);
  }
}

// Export for programmatic use
export { FlakyTestReport, DetectionOptions, TestAnalysis };

// Run if executed directly
if (require.main === module) {
  main();
}
