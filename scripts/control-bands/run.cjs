#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Delivery control bands — detection and tier 1 (log) only.
 *
 * Deterministic, no model involved: fetches CI / nightly runs and merged PRs
 * read-only from GitHub, classifies infrastructure noise out, scores each
 * metric in bands.yaml against a trailing baseline with Western Electric
 * rules 1–4 (stats.cjs), and writes a JSON report plus a Markdown summary.
 * Tiers 2 (diagnose) and 3 (propose) are declared in bands.yaml but not
 * wired: this script never invokes Claude, opens issues or PRs, or writes to
 * the repository. Design: docs/05-implementation/2026-11-13-delivery-control-bands.md.
 *
 * Usage: npm run control-bands -- [--days 60] [--config <bands.yaml>]
 *          [--json <file>] [--markdown <file>] [--now <ISO date>]
 *          [--repo owner/name] [--cache-dir <dir>] [--no-cache]
 * Markdown goes to stdout unless --markdown is given.
 * Exit: 0 = report written (breaches included — tier 1 only logs),
 *       1 = runtime error (GitHub / gh failure), 2 = usage or config error.
 */
const fs = require('node:fs');
const path = require('node:path');
const { loadConfig, ConfigError } = require('./config.cjs');
const {
  needsJobs,
  classifyRun,
  isInfraClass,
  dailyPassRate,
  perRunOutcome,
  dailyMedian,
  infraWindows,
} = require('./classify.cjs');
const { evaluateMetric, renderMarkdown } = require('./evaluate.cjs');

const DEFAULT_CONFIG = path.join(__dirname, 'bands.yaml');
const JOB_CONCURRENCY = 8;
const DAY_MS = 86_400_000;

class UsageError extends Error {}

const isoDay = (date) => date.toISOString().slice(0, 10);

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker)
  );
  return results;
}

/** Fetch + classify a workflow's runs once, however many metrics use it. */
function createRunCollector({ source, infra, since }) {
  const cache = new Map();
  return (workflow) => {
    if (!cache.has(workflow)) {
      cache.set(
        workflow,
        (async () => {
          const runs = await source.listWorkflowRuns({ workflow, since });
          const suspects = runs.filter((r) => needsJobs(r, infra));
          const jobs = await mapLimit(suspects, JOB_CONCURRENCY, (r) =>
            source.listRunJobs(r.id)
          );
          const jobsById = new Map(suspects.map((r, i) => [r.id, jobs[i]]));
          return runs.map((r) => ({
            id: r.id,
            event: r.event,
            created_at: r.created_at,
            cls: classifyRun(r, jobsById.get(r.id) || null, infra),
          }));
        })()
      );
    }
    return cache.get(workflow);
  };
}

async function buildPeriods({ metric, collectRuns, source, historySince }) {
  if (metric.source === 'merged_pr_cycle_hours') {
    const prs = await source.listMergedPrs({
      base: metric.base,
      since: historySince,
    });
    const items = prs.map((pr) => ({
      id: pr.number,
      at: pr.merged_at,
      value: (Date.parse(pr.merged_at) - Date.parse(pr.created_at)) / 3_600_000,
    }));
    return {
      periods: dailyMedian(items, { minSample: metric.min_sample }),
      rows: null,
    };
  }
  let rows = await collectRuns(metric.workflow);
  if (metric.event) rows = rows.filter((r) => r.event === metric.event);
  const periods =
    metric.source === 'workflow_run_outcome'
      ? perRunOutcome(rows)
      : dailyPassRate(rows, { minSample: metric.min_sample });
  return { periods, rows };
}

function summarizeInfra(rowsByWorkflow, since) {
  const totals = {};
  const byWorkflow = {};
  for (const [workflow, rows] of rowsByWorkflow) {
    const inRange = rows.filter((r) => r.created_at.slice(0, 10) >= since);
    const counts = {};
    for (const r of inRange) {
      if (isInfraClass(r.cls) || r.cls === 'cancelled')
        counts[r.cls] = (counts[r.cls] || 0) + 1;
    }
    for (const [cls, n] of Object.entries(counts))
      totals[cls] = (totals[cls] || 0) + n;
    byWorkflow[workflow] = { counts, windows: infraWindows(inRange) };
  }
  return { totals, byWorkflow };
}

/**
 * @param {{config: object, source: object, now: Date, days: number}} opts
 * @returns {Promise<object>} the JSON report
 */
async function runControlBands({ config, source, now, days }) {
  const since = isoDay(new Date(now.getTime() - days * DAY_MS));
  const historySince = isoDay(
    new Date(now.getTime() - (days + config.history_days) * DAY_MS)
  );
  const collectRuns = createRunCollector({
    source,
    infra: config.infra,
    since: historySince,
  });
  const metrics = [];
  const rowsByWorkflow = new Map();
  for (const [name, metric] of Object.entries(config.metrics)) {
    const { periods, rows } = await buildPeriods({
      metric,
      collectRuns,
      source,
      historySince,
    });
    if (rows)
      rowsByWorkflow.set(metric.workflow, await collectRuns(metric.workflow));
    metrics.push(evaluateMetric({ name, metric, periods, since }));
  }
  const infra = summarizeInfra(rowsByWorkflow, since);
  return {
    generated_at: now.toISOString(),
    since,
    history_since: historySince,
    metrics,
    infrastructure: infra.totals,
    infrastructure_by_workflow: infra.byWorkflow,
  };
}

const FLAGS = {
  '--config': 'config',
  '--days': 'days',
  '--json': 'json',
  '--markdown': 'markdown',
  '--now': 'now',
  '--repo': 'repo',
  '--cache-dir': 'cacheDir',
};

function parseArgs(argv) {
  const args = { config: DEFAULT_CONFIG, days: 60, noCache: false };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--no-cache') {
      args.noCache = true;
      continue;
    }
    const key = FLAGS[flag];
    if (!key) throw new UsageError(`unknown argument "${flag}"`);
    const value = argv[++i];
    if (value === undefined) throw new UsageError(`${flag} needs a value`);
    args[key] = value;
  }
  args.days = Number(args.days);
  if (!Number.isInteger(args.days) || args.days <= 0)
    throw new UsageError('--days must be a positive integer');
  if (args.now !== undefined && Number.isNaN(Date.parse(args.now)))
    throw new UsageError('--now must be an ISO date');
  return args;
}

function defaultSource(args) {
  const { createGhSource } = require('./github.cjs');
  return createGhSource({
    repo: args.repo,
    ...(args.noCache ? { cacheDir: null } : {}),
    ...(args.cacheDir ? { cacheDir: args.cacheDir } : {}),
  });
}

/**
 * @param {string[]} argv
 * @param {{source?: object, stdout?: Function, stderr?: Function}} [deps]
 * @returns {Promise<number>} exit code
 */
async function main(argv, deps = {}) {
  const stdout = deps.stdout || ((s) => process.stdout.write(`${s}\n`));
  const stderr = deps.stderr || ((s) => process.stderr.write(`${s}\n`));
  let args;
  let config;
  try {
    args = parseArgs(argv);
    config = loadConfig(args.config);
  } catch (error) {
    if (!(error instanceof UsageError || error instanceof ConfigError))
      throw error;
    stderr(`control-bands: ${error.message}`);
    return 2;
  }
  try {
    const report = await runControlBands({
      config,
      source: deps.source || defaultSource(args),
      now: args.now ? new Date(args.now) : new Date(),
      days: args.days,
    });
    const markdown = renderMarkdown(report);
    if (args.json)
      fs.writeFileSync(args.json, `${JSON.stringify(report, null, 2)}\n`);
    if (args.markdown) fs.writeFileSync(args.markdown, `${markdown}\n`);
    else stdout(markdown);
    return 0;
  } catch (error) {
    stderr(`control-bands: ${error.stack || error.message}`);
    return 1;
  }
}

if (require.main === module) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      // main() reports its own failures; this covers an unexpected throw.
      process.stderr.write(`control-bands: ${error?.stack || error}\n`);
      process.exitCode = 1;
    });
}

module.exports = { runControlBands, parseArgs, main, mapLimit };
