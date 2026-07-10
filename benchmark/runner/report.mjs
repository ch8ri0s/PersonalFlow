// SPDX-License-Identifier: EUPL-1.2
/**
 * Aggregate results/runs.jsonl into benchmark/RESULTS.md.
 *
 * Metrics: per model×task pass@1 (over N runs), difficulty-weighted global
 * score, total + per-passing-task cost (perf/prix), average latency, and
 * qualitative failure-mode notes.
 *
 * Usage: node benchmark/runner/report.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { BENCH_ROOT, loadModelsConfig, listTasks, loadTask } from './lib/config.mjs';

function readRuns() {
  const p = path.join(BENCH_ROOT, 'results', 'runs.jsonl');
  if (!fs.existsSync(p)) return [];
  return fs
    .readFileSync(p, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

function pct(n) {
  return `${Math.round(n * 100)}%`;
}

function main() {
  const runs = readRuns();
  const modelsCfg = loadModelsConfig();
  const tasks = listTasks().map(loadTask);

  if (runs.length === 0) {
    console.error('No results yet. Run `node benchmark/runner/run.mjs` first.');
    process.exit(1);
  }

  const models = [...new Set(runs.map((r) => r.model))];
  const taskIds = tasks.map((t) => t.meta.id);
  const weightOf = Object.fromEntries(tasks.map((t) => [t.meta.id, t.meta.weight]));
  const diffOf = Object.fromEntries(tasks.map((t) => [t.meta.id, t.meta.difficulty]));
  const labelOf = Object.fromEntries(modelsCfg.models.map((m) => [m.key, m.label]));

  // model -> task -> {passed, total}
  const grid = {};
  for (const m of models) grid[m] = {};
  for (const r of runs) {
    const cell = (grid[r.model][r.task] ??= { passed: 0, total: 0 });
    cell.total++;
    if (r.passed) cell.passed++;
  }

  const perModel = {};
  for (const m of models) {
    const mRuns = runs.filter((r) => r.model === m);
    let wSum = 0;
    let wTotal = 0;
    for (const id of taskIds) {
      const c = grid[m][id];
      if (!c) continue;
      const rate = c.total ? c.passed / c.total : 0;
      wSum += rate * weightOf[id];
      wTotal += weightOf[id];
    }
    perModel[m] = {
      weightedScore: wTotal ? wSum / wTotal : 0,
      cost: mRuns.reduce((s, r) => s + r.cost_usd, 0),
      passedRuns: mRuns.filter((r) => r.passed).length,
      avgLatency: mRuns.length
        ? Math.round(mRuns.reduce((s, r) => s + r.latency_ms, 0) / mRuns.length)
        : 0,
      parseFails: mRuns.filter((r) => r.api_ok && !r.parse_ok).length,
      apiErrors: mRuns.filter((r) => !r.api_ok).length,
      totalRuns: mRuns.length,
    };
  }

  const ranked = [...models].sort(
    (a, b) => perModel[b].weightedScore - perModel[a].weightedScore
  );

  const lines = [];
  lines.push('# RESULTS.md — PersonalFLOW model benchmark', '');
  lines.push(
    `Generated from ${runs.length} runs across ${models.length} models and ${taskIds.length} tasks.`,
    ''
  );

  // Model × task pass@1 grid.
  lines.push('## Pass rate by model × task (pass@1 over runs)', '');
  lines.push('| Task | Diff | ' + ranked.map((m) => labelOf[m] ?? m).join(' | ') + ' |');
  lines.push('|---|---|' + ranked.map(() => '---').join('|') + '|');
  for (const id of taskIds) {
    const cells = ranked.map((m) => {
      const c = grid[m][id];
      return c ? `${c.passed}/${c.total}` : '—';
    });
    lines.push(`| ${id} | ${diffOf[id]} | ${cells.join(' | ')} |`);
  }
  lines.push('');

  // Leaderboard.
  lines.push('## Leaderboard (difficulty-weighted)', '');
  lines.push('| Rank | Model | Weighted score | Passed runs | Total cost | Cost / passing run | Avg latency | Parse fails | API errors |');
  lines.push('|---|---|---|---|---|---|---|---|---|');
  ranked.forEach((m, i) => {
    const p = perModel[m];
    const costPerPass = p.passedRuns ? `$${(p.cost / p.passedRuns).toFixed(4)}` : 'n/a';
    lines.push(
      `| ${i + 1} | ${labelOf[m] ?? m} | ${pct(p.weightedScore)} | ${p.passedRuns}/${p.totalRuns} | $${p.cost.toFixed(4)} | ${costPerPass} | ${p.avgLatency}ms | ${p.parseFails} | ${p.apiErrors} |`
    );
  });
  lines.push('');

  // Qualitative notes.
  lines.push('## Observations', '');
  for (const m of ranked) {
    const p = perModel[m];
    const notes = [];
    if (p.parseFails > 0) notes.push(`${p.parseFails} unparseable response(s)`);
    if (p.apiErrors > 0) notes.push(`${p.apiErrors} API error(s)`);
    const hardCells = tasks
      .filter((t) => t.meta.difficulty === 'hard')
      .map((t) => grid[m][t.meta.id])
      .filter(Boolean);
    const hardPass = hardCells.reduce((s, c) => s + c.passed, 0);
    const hardTotal = hardCells.reduce((s, c) => s + c.total, 0);
    notes.push(`hard-tier: ${hardPass}/${hardTotal}`);
    lines.push(`- **${labelOf[m] ?? m}** — ${notes.join('; ')}.`);
  }
  lines.push('');

  // Recommendation.
  const winner = ranked[0];
  const cheapestPass = [...ranked]
    .filter((m) => perModel[m].passedRuns > 0)
    .sort((a, b) => perModel[a].cost / perModel[a].passedRuns - perModel[b].cost / perModel[b].passedRuns)[0];
  lines.push('## Recommendation', '');
  lines.push(
    `- **Highest capability:** ${labelOf[winner] ?? winner} (${pct(perModel[winner].weightedScore)} weighted).`
  );
  if (cheapestPass) {
    lines.push(
      `- **Best perf/price:** ${labelOf[cheapestPass] ?? cheapestPass} at $${(perModel[cheapestPass].cost / perModel[cheapestPass].passedRuns).toFixed(4)} per passing run.`
    );
  }
  lines.push(
    '',
    '> Weighted score = Σ(task pass-rate × difficulty weight) / Σ(weights), weights easy=1 / medium=2 / hard=3.'
  );
  lines.push('');

  const out = path.join(BENCH_ROOT, 'RESULTS.md');
  fs.writeFileSync(out, lines.join('\n'));
  console.log(`Wrote ${out}`);
}

main();
