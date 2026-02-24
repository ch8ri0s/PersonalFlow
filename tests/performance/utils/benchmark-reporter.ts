/**
 * Performance Benchmark Reporter
 *
 * Generates performance reports and tracks baselines over time
 */

import { writeFileSync, existsSync, readFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import type { PerformanceBaseline, PerformanceResult } from './performance-matchers';

export interface BenchmarkResult {
  name: string;
  category: string;
  performance: PerformanceResult;
  baseline?: PerformanceBaseline;
  threshold?: {
    maxDuration: number;
    maxMemoryMB?: number;
  };
  passed: boolean;
  regression?: boolean;
  regressionPercent?: number;
  timestamp: string;
}

export interface BenchmarkReport {
  runId: string;
  timestamp: string;
  results: BenchmarkResult[];
  summary: {
    total: number;
    passed: number;
    failed: number;
    regressions: number;
    totalDuration: number;
  };
  environment: {
    nodeVersion: string;
    platform: string;
    arch: string;
    cpus: number;
    totalMemoryGB: number;
  };
}

export class BenchmarkReporter {
  private results: BenchmarkResult[] = [];
  private baselineDir: string;
  private reportDir: string;
  private runId: string;

  constructor(baseDir: string = process.cwd()) {
    this.baselineDir = join(baseDir, 'tests/performance/baselines');
    this.reportDir = join(baseDir, 'tests/performance/reports');
    this.runId = `run-${Date.now()}`;

    // Ensure directories exist
    this.ensureDirectories();
  }

  private ensureDirectories(): void {
    if (!existsSync(this.baselineDir)) {
      mkdirSync(this.baselineDir, { recursive: true });
    }
    if (!existsSync(this.reportDir)) {
      mkdirSync(this.reportDir, { recursive: true });
    }
  }

  /**
   * Add a benchmark result
   */
  addResult(result: BenchmarkResult): void {
    this.results.push(result);
  }

  /**
   * Load baseline for a specific benchmark
   */
  loadBaseline(benchmarkName: string): PerformanceBaseline | null {
    const baselinePath = join(this.baselineDir, `${benchmarkName}.json`);

    if (!existsSync(baselinePath)) {
      return null;
    }

    try {
      const data = readFileSync(baselinePath, 'utf-8');
      return JSON.parse(data);
    } catch (error) {
      console.warn(`Failed to load baseline for ${benchmarkName}:`, error);
      return null;
    }
  }

  /**
   * Save baseline for a specific benchmark
   */
  saveBaseline(benchmarkName: string, result: PerformanceResult): void {
    const baseline: PerformanceBaseline = {
      duration: result.duration,
      memoryMB: result.memoryUsed ? result.memoryUsed / 1024 / 1024 : undefined,
      timestamp: new Date().toISOString(),
      samples: result.iterations || 1,
    };

    const baselinePath = join(this.baselineDir, `${benchmarkName}.json`);
    writeFileSync(baselinePath, JSON.stringify(baseline, null, 2));
  }

  /**
   * Update baseline if current performance is better
   */
  updateBaselineIfBetter(benchmarkName: string, result: PerformanceResult): boolean {
    const currentBaseline = this.loadBaseline(benchmarkName);

    if (!currentBaseline) {
      this.saveBaseline(benchmarkName, result);
      return true;
    }

    // Update if at least 10% faster and uses less or similar memory
    const isFaster = result.duration < currentBaseline.duration * 0.9;
    const memoryOk =
      !result.memoryUsed ||
      !currentBaseline.memoryMB ||
      result.memoryUsed / 1024 / 1024 <= currentBaseline.memoryMB * 1.1;

    if (isFaster && memoryOk) {
      this.saveBaseline(benchmarkName, result);
      return true;
    }

    return false;
  }

  /**
   * Generate full benchmark report
   */
  generateReport(): BenchmarkReport {
    const passed = this.results.filter((r) => r.passed).length;
    const failed = this.results.length - passed;
    const regressions = this.results.filter((r) => r.regression).length;
    const totalDuration = this.results.reduce(
      (sum, r) => sum + r.performance.duration,
      0
    );

    const report: BenchmarkReport = {
      runId: this.runId,
      timestamp: new Date().toISOString(),
      results: this.results,
      summary: {
        total: this.results.length,
        passed,
        failed,
        regressions,
        totalDuration,
      },
      environment: {
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        cpus: require('os').cpus().length,
        totalMemoryGB: require('os').totalmem() / 1024 / 1024 / 1024,
      },
    };

    return report;
  }

  /**
   * Save report to JSON file
   */
  saveReport(): string {
    const report = this.generateReport();
    const reportPath = join(this.reportDir, `${this.runId}.json`);
    writeFileSync(reportPath, JSON.stringify(report, null, 2));
    return reportPath;
  }

  /**
   * Generate HTML report
   */
  generateHTMLReport(): string {
    const report = this.generateReport();
    const html = this.renderHTMLReport(report);
    const htmlPath = join(this.reportDir, `${this.runId}.html`);
    writeFileSync(htmlPath, html);
    return htmlPath;
  }

  /**
   * Render HTML report
   */
  private renderHTMLReport(report: BenchmarkReport): string {
    const categorizedResults = this.categorizeResults(report.results);

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Performance Benchmark Report - ${report.runId}</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 2rem; background: #f5f5f5; }
        .container { max-width: 1200px; margin: 0 auto; background: white; padding: 2rem; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
        h1 { color: #333; margin-bottom: 0.5rem; }
        .meta { color: #666; font-size: 0.9rem; margin-bottom: 2rem; }
        .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; margin-bottom: 2rem; }
        .summary-card { background: #f8f9fa; padding: 1.5rem; border-radius: 6px; border-left: 4px solid #007bff; }
        .summary-card.success { border-left-color: #28a745; }
        .summary-card.danger { border-left-color: #dc3545; }
        .summary-card.warning { border-left-color: #ffc107; }
        .summary-card h3 { font-size: 0.875rem; color: #666; margin-bottom: 0.5rem; text-transform: uppercase; }
        .summary-card .value { font-size: 2rem; font-weight: bold; color: #333; }
        .category { margin-bottom: 2rem; }
        .category h2 { color: #333; margin-bottom: 1rem; padding-bottom: 0.5rem; border-bottom: 2px solid #007bff; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 1rem; }
        th { background: #f8f9fa; padding: 0.75rem; text-align: left; font-weight: 600; color: #333; }
        td { padding: 0.75rem; border-bottom: 1px solid #e9ecef; }
        .status { display: inline-block; padding: 0.25rem 0.5rem; border-radius: 4px; font-size: 0.75rem; font-weight: 600; }
        .status.pass { background: #d4edda; color: #155724; }
        .status.fail { background: #f8d7da; color: #721c24; }
        .status.regression { background: #fff3cd; color: #856404; }
        .metric { font-family: 'Monaco', 'Courier New', monospace; font-size: 0.875rem; }
        .baseline { color: #666; font-size: 0.875rem; }
        .footer { margin-top: 2rem; padding-top: 1rem; border-top: 1px solid #e9ecef; color: #666; font-size: 0.875rem; }
    </style>
</head>
<body>
    <div class="container">
        <h1>Performance Benchmark Report</h1>
        <div class="meta">
            Run ID: ${report.runId}<br>
            Timestamp: ${new Date(report.timestamp).toLocaleString()}<br>
            Node: ${report.environment.nodeVersion} | ${report.environment.platform} ${report.environment.arch} | ${report.environment.cpus} CPUs | ${report.environment.totalMemoryGB.toFixed(1)}GB RAM
        </div>

        <div class="summary">
            <div class="summary-card">
                <h3>Total Tests</h3>
                <div class="value">${report.summary.total}</div>
            </div>
            <div class="summary-card success">
                <h3>Passed</h3>
                <div class="value">${report.summary.passed}</div>
            </div>
            <div class="summary-card danger">
                <h3>Failed</h3>
                <div class="value">${report.summary.failed}</div>
            </div>
            <div class="summary-card warning">
                <h3>Regressions</h3>
                <div class="value">${report.summary.regressions}</div>
            </div>
            <div class="summary-card">
                <h3>Total Duration</h3>
                <div class="value">${report.summary.totalDuration.toFixed(0)}ms</div>
            </div>
        </div>

        ${Object.entries(categorizedResults)
          .map(
            ([category, results]) => `
        <div class="category">
            <h2>${category}</h2>
            <table>
                <thead>
                    <tr>
                        <th>Benchmark</th>
                        <th>Duration</th>
                        <th>Memory</th>
                        <th>Baseline</th>
                        <th>Status</th>
                    </tr>
                </thead>
                <tbody>
                    ${results
                      .map(
                        (result) => `
                    <tr>
                        <td>${result.name}</td>
                        <td class="metric">${result.performance.duration.toFixed(2)}ms</td>
                        <td class="metric">${result.performance.memoryUsed ? `${(result.performance.memoryUsed / 1024 / 1024).toFixed(2)}MB` : 'N/A'}</td>
                        <td class="baseline">
                            ${result.baseline ? `${result.baseline.duration.toFixed(2)}ms` : 'No baseline'}
                            ${result.regressionPercent ? `<br><span style="color: ${result.regressionPercent > 0 ? '#dc3545' : '#28a745'}">${result.regressionPercent > 0 ? '+' : ''}${result.regressionPercent.toFixed(1)}%</span>` : ''}
                        </td>
                        <td>
                            <span class="status ${result.passed ? 'pass' : 'fail'}">${result.passed ? 'PASS' : 'FAIL'}</span>
                            ${result.regression ? '<span class="status regression">REGRESSION</span>' : ''}
                        </td>
                    </tr>
                    `
                      )
                      .join('')}
                </tbody>
            </table>
        </div>
        `
          )
          .join('')}

        <div class="footer">
            Generated by PersonalFlow Performance Testing Suite
        </div>
    </div>
</body>
</html>`;
  }

  /**
   * Categorize results by category
   */
  private categorizeResults(
    results: BenchmarkResult[]
  ): Record<string, BenchmarkResult[]> {
    const categorized: Record<string, BenchmarkResult[]> = {};

    for (const result of results) {
      if (!categorized[result.category]) {
        categorized[result.category] = [];
      }
      categorized[result.category].push(result);
    }

    return categorized;
  }

  /**
   * Print console summary
   */
  printSummary(): void {
    const report = this.generateReport();

    console.log('\n' + '='.repeat(80));
    console.log('PERFORMANCE BENCHMARK SUMMARY');
    console.log('='.repeat(80));
    console.log(`Run ID: ${report.runId}`);
    console.log(`Timestamp: ${new Date(report.timestamp).toLocaleString()}`);
    console.log('');
    console.log(`Total Tests: ${report.summary.total}`);
    console.log(`✓ Passed: ${report.summary.passed}`);
    console.log(`✗ Failed: ${report.summary.failed}`);
    console.log(`⚠ Regressions: ${report.summary.regressions}`);
    console.log(`Total Duration: ${report.summary.totalDuration.toFixed(2)}ms`);
    console.log('');

    // Group by category
    const categorized = this.categorizeResults(report.results);

    Object.entries(categorized).forEach(([category, results]) => {
      console.log(`\n${category.toUpperCase()}`);
      console.log('-'.repeat(80));

      results.forEach((result) => {
        const status = result.passed ? '✓' : '✗';
        const regression = result.regression ? ' [REGRESSION]' : '';
        const change = result.regressionPercent
          ? ` (${result.regressionPercent > 0 ? '+' : ''}${result.regressionPercent.toFixed(1)}%)`
          : '';

        console.log(
          `${status} ${result.name}: ${result.performance.duration.toFixed(2)}ms${change}${regression}`
        );
      });
    });

    console.log('\n' + '='.repeat(80) + '\n');
  }
}
