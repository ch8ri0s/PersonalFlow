/**
 * E2E Report Generator
 * Creates JSON and Markdown reports from defect data.
 */
import * as fs from 'fs';
import * as path from 'path';
import { execFileSync } from 'child_process';
import type {
  E2EReport,
  Defect,
  DefectSeverity,
  DefectCategory,
} from './types';

const REPORTS_DIR = path.join(process.cwd(), 'tests/e2e-reports');

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function getGitInfo(): { branch: string; sha: string } {
  try {
    const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      encoding: 'utf-8',
    }).trim();
    const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      encoding: 'utf-8',
    }).trim();
    return { branch, sha };
  } catch {
    return { branch: 'unknown', sha: 'unknown' };
  }
}

function getAppVersion(): string {
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf-8')
    );
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function summarizeDefects(defects: Defect[]): E2EReport['summary'] {
  const severities: DefectSeverity[] = [
    'critical',
    'high',
    'medium',
    'low',
    'info',
  ];
  const categories: DefectCategory[] = [
    'crash',
    'navigation',
    'form',
    'i18n',
    'a11y',
    'visual',
    'data',
    'performance',
    'state',
  ];

  const by_severity = Object.fromEntries(
    severities.map((s) => [s, defects.filter((d) => d.severity === s).length])
  ) as Record<DefectSeverity, number>;

  const by_category = Object.fromEntries(
    categories.map((c) => [c, defects.filter((d) => d.category === c).length])
  ) as Record<DefectCategory, number>;

  return {
    total_defects: defects.length,
    by_severity,
    by_category,
  };
}

export interface GenerateReportOptions {
  type: 'exploratory' | 'deterministic';
  defects: Defect[];
  durationSeconds: number;
  stepsExecuted: number;
  coverage: {
    routes_visited: number;
    routes_total: number;
    actions_performed: number;
    unique_selectors_interacted: number;
  };
}

/**
 * Generate a full E2E report (JSON + Markdown).
 * Creates timestamped files plus `latest.json` / `latest.md` copies.
 */
export function generateReport(options: GenerateReportOptions): {
  jsonPath: string;
  mdPath: string;
} {
  ensureDir(REPORTS_DIR);
  const git = getGitInfo();
  const appVersion = getAppVersion();
  const timestamp = new Date().toISOString();
  const fileTimestamp = timestamp.replace(/[:.]/g, '-');

  const report: E2EReport = {
    meta: {
      type: options.type,
      timestamp,
      duration_seconds: options.durationSeconds,
      app_version: appVersion,
      git_branch: git.branch,
      git_sha: git.sha,
      steps_executed: options.stepsExecuted,
      coverage: options.coverage,
    },
    defects: options.defects,
    summary: summarizeDefects(options.defects),
  };

  // Write JSON
  const jsonFilename = `report-${options.type}-${fileTimestamp}.json`;
  const jsonPath = path.join(REPORTS_DIR, jsonFilename);
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf-8');

  // Write latest.json
  const latestJsonPath = path.join(REPORTS_DIR, 'latest.json');
  fs.writeFileSync(latestJsonPath, JSON.stringify(report, null, 2), 'utf-8');

  // Write Markdown
  const mdFilename = `report-${options.type}-${fileTimestamp}.md`;
  const mdPath = path.join(REPORTS_DIR, mdFilename);
  const mdContent = generateMarkdown(report);
  fs.writeFileSync(mdPath, mdContent, 'utf-8');

  // Write latest.md
  const latestMdPath = path.join(REPORTS_DIR, 'latest.md');
  fs.writeFileSync(latestMdPath, mdContent, 'utf-8');

  return { jsonPath, mdPath };
}

function generateMarkdown(report: E2EReport): string {
  const lines: string[] = [];
  lines.push(`# E2E Test Report — ${report.meta.type}`);
  lines.push('');
  lines.push(`**Date:** ${report.meta.timestamp}`);
  lines.push(`**Duration:** ${report.meta.duration_seconds}s`);
  lines.push(`**App Version:** ${report.meta.app_version}`);
  lines.push(`**Branch:** ${report.meta.git_branch} (${report.meta.git_sha})`);
  lines.push(`**Steps:** ${report.meta.steps_executed}`);
  lines.push('');

  // Coverage
  const cov = report.meta.coverage;
  lines.push('## Coverage');
  lines.push(`- Routes visited: ${cov.routes_visited} / ${cov.routes_total}`);
  lines.push(`- Actions performed: ${cov.actions_performed}`);
  lines.push(`- Unique selectors: ${cov.unique_selectors_interacted}`);
  lines.push('');

  // Summary
  lines.push('## Summary');
  lines.push(`**Total defects: ${report.summary.total_defects}**`);
  lines.push('');
  lines.push('### By Severity');
  for (const [sev, count] of Object.entries(report.summary.by_severity)) {
    if (count > 0) lines.push(`- **${sev}**: ${count}`);
  }
  lines.push('');
  lines.push('### By Category');
  for (const [cat, count] of Object.entries(report.summary.by_category)) {
    if (count > 0) lines.push(`- **${cat}**: ${count}`);
  }
  lines.push('');

  // Defects
  if (report.defects.length > 0) {
    lines.push('## Defects');
    lines.push('');

    for (const defect of report.defects) {
      lines.push(`### [${defect.severity.toUpperCase()}] ${defect.title}`);
      lines.push('');
      lines.push(`- **Category:** ${defect.category}`);
      lines.push(`- **Route:** ${defect.route}`);
      lines.push(`- **Trigger:** ${defect.action_that_triggered}`);
      lines.push(`- **Detector:** ${defect.detector}`);
      lines.push('');
      lines.push(defect.description);
      lines.push('');

      if (defect.steps_to_reproduce.length > 0) {
        lines.push('**Steps to reproduce:**');
        defect.steps_to_reproduce.forEach((s, i) =>
          lines.push(`${i + 1}. ${s}`)
        );
        lines.push('');
      }

      if (defect.evidence.screenshot) {
        lines.push(`**Screenshot:** ${defect.evidence.screenshot}`);
      }
      lines.push('');
      lines.push('---');
      lines.push('');
    }
  }

  return lines.join('\n');
}
