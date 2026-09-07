#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Patch (new-code) coverage gate — ADR-014, "Option C".
 *
 * Computes the percentage of CHANGED executable lines (added/modified vs the
 * merge base) that tests cover, using the lcov report vitest already emits
 * (`coverage/lcov.info`). This is the "coverage on new code" guard that
 * SonarCloud Automatic Analysis cannot provide — Automatic Analysis does not
 * ingest coverage. Sonar stays on Automatic Analysis for bugs / smells /
 * duplication / security; coverage-on-new-code lives here, in CI, for free.
 *
 * Usage:
 *   node scripts/diff-coverage.cjs                       # base=origin/dev, min=80
 *   node scripts/diff-coverage.cjs --base <sha> --min 85
 *   DIFF_COVERAGE_BASE=<ref-or-sha> DIFF_COVERAGE_MIN=80 DIFF_COVERAGE_STRICT=1 \
 *     node scripts/diff-coverage.cjs
 *
 * Exit 0 = pass (or nothing measurable changed); exit 1 = below threshold.
 *
 * Scope mirrors vitest.config.ts `coverage.include`/`exclude`, plus the preload
 * bridge (`src/main/preload/**`) which is exercised by e2e, not unit tests.
 *
 * KNOWN LIMITATION (v1): the gate consumes the UNIT-suite lcov. A new file
 * covered only by integration/e2e tests will be absent from lcov. With
 * DIFF_COVERAGE_STRICT=1 (set in CI alongside ENFORCE) that is a failure, not
 * a soft warning. Changed lines in files the unit suite *does* load are always
 * enforced when measurable. An empty measurement set (all changed files absent
 * from lcov) is never reported as 100%.
 */
const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const REPO = process.cwd();
const LCOV = path.join(REPO, 'coverage', 'lcov.info');

function arg(name, envName, def) {
  const i = process.argv.indexOf(`--${name}`);
  if (i !== -1 && process.argv[i + 1]) return process.argv[i + 1];
  if (envName && process.env[envName]) return process.env[envName];
  return def;
}
const BASE = arg('base', 'DIFF_COVERAGE_BASE', 'origin/dev');
const MIN = Number(arg('min', 'DIFF_COVERAGE_MIN', '80'));
const STRICT = process.env.DIFF_COVERAGE_STRICT === '1';
// Ratchet rollout: observe by default (report, exit 0); set
// DIFF_COVERAGE_ENFORCE=1 to make the gate block (exit 1) below threshold.
const ENFORCE = process.env.DIFF_COVERAGE_ENFORCE === '1';

const INCLUDE_RE = /^src\/.*\.(ts|tsx|js|jsx)$/;
const EXCLUDE_RE = [
  /\.d\.ts$/,
  /(^|\/)__tests__\//,
  /(^|\/)__stories__\//, // storybook design-system guides -- presentation-only, not unit-tested
  /\.(test|spec)\.(ts|tsx|js|jsx)$/,
  /(^|\/)types\//,
  /\/index\.(ts|tsx|js|jsx)$/,
  /^src\/main\/index\.ts$/,
  // AI utilityProcess entry — same class as main/index: process wiring only
  /^src\/main\/aiProcess\.ts$/,
  /^src\/main\/preload(\.ts$|\/)/, // preload bridge — e2e-covered, not unit
  // DB migrations — integration-covered (tests/integration/migrations/), never
  // loaded in unit runs where better-sqlite3 is globally mocked
  /^src\/database\/migrations\//,
  /^src\/renderer\/src\/main\.tsx$/,
  // Sigma.js / WebGL canvas renderers -- e2e/visual-covered, not unit-testable
  /^src\/renderer\/src\/components\/RelationshipGraph\/(SigmaGraphCanvas|SigmaEventHandlers|drawCommunityHalos|drawDashedEdges)\.(ts|tsx)$/,
  /^src\/renderer\/src\/graph-mode\/GraphModeCanvas\.tsx$/,
];
const inScope = (f) => INCLUDE_RE.test(f) && !EXCLUDE_RE.some((re) => re.test(f));

function resolveBase() {
  try {
    const mb = execSync(`git merge-base ${BASE} HEAD`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
    }).trim();
    if (mb) return mb;
  } catch {
    /* BASE may already be a SHA, or not fetched — fall through */
  }
  return BASE;
}

const FILE_HEADER_RE = /^\+\+\+ b\/(.+)$/;
const HUNK_HEADER_RE = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;

function getDiff(base) {
  try {
    return execSync(`git diff --diff-filter=ACM --unified=0 ${base} HEAD`, {
      encoding: 'utf8',
      maxBuffer: 128 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
  } catch (e) {
    console.log(
      `diff-coverage: cannot diff against "${BASE}" (${e.message.split('\n')[0]}) — skipping gate.`
    );
    process.exit(0);
  }
}

function addAddedLines(lineSet, start, countRaw) {
  const count = countRaw === undefined ? 1 : Number(countRaw);
  for (let i = 0; i < count; i++) lineSet.add(start + i);
}

function changedLines() {
  const diff = getDiff(resolveBase());
  const map = new Map();
  let cur = null;
  for (const line of diff.split('\n')) {
    const file = FILE_HEADER_RE.exec(line);
    if (file) {
      cur = inScope(file[1]) ? file[1] : null;
      if (cur && !map.has(cur)) map.set(cur, new Set());
      continue;
    }
    const hunk = cur && HUNK_HEADER_RE.exec(line);
    if (hunk) addAddedLines(map.get(cur), Number(hunk[1]), hunk[2]);
  }
  return map;
}

function lcovHits() {
  if (!fs.existsSync(LCOV)) {
    const msg = `diff-coverage: ${path.relative(REPO, LCOV)} not found — vitest may have crashed before flushing coverage.`;
    if (ENFORCE) {
      console.error(msg);
      process.exit(1);
    }
    console.log(
      `⚠️  ${msg}\n⚠️  diff-coverage: OBSERVE MODE — skipping gate (set DIFF_COVERAGE_ENFORCE=1 to fail).`
    );
    process.exit(0);
  }
  const files = new Map();
  let cur = null;
  for (const line of fs.readFileSync(LCOV, 'utf8').split('\n')) {
    if (line.startsWith('SF:')) {
      const rel = path
        .relative(REPO, path.resolve(REPO, line.slice(3).trim()))
        .split(path.sep)
        .join('/');
      cur = rel;
      files.set(cur, new Map());
    } else if (line.startsWith('DA:') && cur) {
      const [ln, hits] = line.slice(3).split(',');
      files.get(cur).set(Number(ln), Number(hits));
    } else if (line === 'end_of_record') {
      cur = null;
    }
  }
  return files;
}

/**
 * Decide pass/fail from aggregated patch stats.
 * Pure — unit-tested. totalExec===0 with unmeasured files must not look like 100%.
 */
function computeOverallPercent(totalExec, totalCov, unmeasuredCount) {
  if (totalExec > 0) {
    return (totalCov / totalExec) * 100;
  }
  if (unmeasuredCount > 0) {
    return 0;
  }
  return 100;
}

function evaluatePatchCoverage({
  totalExec,
  totalCov,
  unmeasuredCount,
  min,
  strict,
}) {
  const overall = computeOverallPercent(totalExec, totalCov, unmeasuredCount);

  const reasons = [];
  if (totalExec > 0 && overall + 1e-9 < min) {
    reasons.push('below-min');
  }
  if (strict && unmeasuredCount > 0) {
    reasons.push('unmeasured');
  }
  // Nothing measurable and every changed file missing from lcov — false green
  // even when STRICT is off (local observe). Callers still need ENFORCE to exit 1.
  if (totalExec === 0 && unmeasuredCount > 0) {
    reasons.push('nothing-measurable');
  }

  return { overall, failed: reasons.length > 0, reasons };
}

/** Score one file's changed lines against its lcov hit map. */
function scoreFileAgainstLcov(lines, hitMap) {
  let exec = 0;
  let cov = 0;
  const uncovered = [];
  for (const ln of [...lines].sort((a, b) => a - b)) {
    if (!hitMap.has(ln)) continue;
    exec++;
    if (hitMap.get(ln) > 0) cov++;
    else uncovered.push(ln);
  }
  return { exec, cov, uncovered };
}

/** Aggregate patch rows + unmeasured list from changed lines ∩ lcov. */
function aggregatePatchCoverage(changed, lcov) {
  let totalExec = 0;
  let totalCov = 0;
  const rows = [];
  const unmeasured = [];

  for (const [file, lines] of [...changed].sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    const hitMap = lcov.get(file);
    if (!hitMap) {
      unmeasured.push(file);
      continue;
    }
    const { exec, cov, uncovered } = scoreFileAgainstLcov(lines, hitMap);
    if (exec > 0) {
      totalExec += exec;
      totalCov += cov;
      rows.push({ file, exec, cov, pct: (cov / exec) * 100, uncovered });
    }
  }

  return { totalExec, totalCov, rows, unmeasured };
}

function formatUncoveredSample(uncovered) {
  if (!uncovered.length) return '';
  const sample = uncovered.slice(0, 12).join(', ');
  const more = uncovered.length > 12 ? ' …' : '';
  return `\n        uncovered: ${sample}${more}`;
}

function printPatchReport(rows, unmeasured) {
  console.log(`\nPatch coverage (new/changed lines vs ${BASE}) — min ${MIN}%\n`);
  for (const r of rows) {
    const tag = r.pct + 1e-9 >= MIN ? '✅' : '❌';
    console.log(
      `  ${tag} ${r.pct.toFixed(1).padStart(5)}%  ${r.file}  (${r.cov}/${r.exec})${formatUncoveredSample(r.uncovered)}`
    );
  }
  for (const f of unmeasured) {
    console.log(`  ⚠️  ----  ${f}  (not in unit lcov — integration/e2e only?)`);
  }
}

function printFailureReasons(reasons, overall, unmeasuredCount) {
  if (reasons.includes('below-min')) {
    console.error(
      `\n❌ diff-coverage: ${overall.toFixed(1)}% < ${MIN}% minimum on new code.`
    );
  }
  if (reasons.includes('unmeasured')) {
    console.error(
      `\n❌ diff-coverage (strict): ${unmeasuredCount} changed in-scope file(s) absent from coverage.`
    );
    return;
  }
  if (reasons.includes('nothing-measurable')) {
    console.error(
      `\n❌ diff-coverage: ${unmeasuredCount} changed file(s) have no coverage data — not treating as 100%.`
    );
  }
}

function exitAfterFailure() {
  if (ENFORCE) process.exit(1);
  console.log(
    '\n⚠️  diff-coverage: OBSERVE MODE — reporting only (set DIFF_COVERAGE_ENFORCE=1 to block).'
  );
  process.exit(0);
}

module.exports = {
  evaluatePatchCoverage,
  computeOverallPercent,
  inScope,
  INCLUDE_RE,
  EXCLUDE_RE,
};

function main() {
  const changed = changedLines();
  if (changed.size === 0) {
    console.log(
      '✅ diff-coverage: no changed in-scope source files — gate passes.'
    );
    process.exit(0);
  }

  const { totalExec, totalCov, rows, unmeasured } = aggregatePatchCoverage(
    changed,
    lcovHits()
  );
  printPatchReport(rows, unmeasured);

  const { overall, failed, reasons } = evaluatePatchCoverage({
    totalExec,
    totalCov,
    unmeasuredCount: unmeasured.length,
    min: MIN,
    strict: STRICT,
  });

  console.log(
    `\n  Overall: ${overall.toFixed(1)}% of ${totalExec} changed executable line(s) covered.`
  );

  if (failed) {
    printFailureReasons(reasons, overall, unmeasured.length);
    exitAfterFailure();
  }
  console.log('\n✅ diff-coverage: new-code coverage gate passed.');
  process.exit(0);
}

if (require.main === module) {
  main();
}

