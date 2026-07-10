// SPDX-License-Identifier: EUPL-1.2
/**
 * Pre-run cost + volume estimate. Makes NO API calls.
 *
 * Input tokens are counted from the actual assembled prompts (~4 chars/token).
 * Output tokens are projected from each task's reference solution size (the
 * model must return the whole file), with a low/high band to account for
 * hidden reasoning tokens emitted by reasoning models.
 *
 * Usage: node benchmark/runner/estimate.mjs [--runs=N]
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  loadEnv,
  loadModelsConfig,
  loadRunnerConfig,
  listTasks,
  loadTask,
  buildPrompt,
} from './lib/config.mjs';
import { estimateTokens } from './lib/cost.mjs';

const REASONING_BUFFER_TOKENS = 5000; // high-band allowance per call

function referenceOutputTokens(task) {
  let chars = 0;
  for (const name of task.meta.editable_files ?? []) {
    const p = path.join(task.taskDir, 'reference', name);
    if (fs.existsSync(p)) chars += fs.readFileSync(p, 'utf8').length;
  }
  // +15% for surrounding formatting (fences, FILE headers).
  return Math.ceil((chars / 4) * 1.15);
}

function fmt(n) {
  return `$${n.toFixed(2)}`;
}

function main() {
  const args = Object.fromEntries(
    process.argv.slice(2).map((a) => {
      const m = a.match(/^--([^=]+)=(.*)$/);
      return m ? [m[1], m[2]] : [a.replace(/^--/, ''), true];
    })
  );
  const env = { ...loadEnv(), ...process.env };
  const modelsCfg = loadModelsConfig();
  const runnerCfg = loadRunnerConfig();
  const runs = Number(args.runs ?? runnerCfg.runs_per_pair);
  const tasks = listTasks().map(loadTask);

  // Per-task token profile.
  const taskProfile = tasks.map((t) => ({
    id: t.meta.id,
    difficulty: t.meta.difficulty,
    inputTokens: estimateTokens(buildPrompt(t)),
    outLow: referenceOutputTokens(t),
    outHigh: referenceOutputTokens(t) + REASONING_BUFFER_TOKENS,
  }));

  const totalInput = taskProfile.reduce((s, t) => s + t.inputTokens, 0);
  console.log(
    `\nTasks: ${tasks.length} | runs/pair: ${runs} | avg input ~${Math.round(
      totalInput / tasks.length
    )} tok/prompt\n`
  );

  console.log(
    'Model'.padEnd(18) + 'in$/1M out$/1M   low($)   high($)   keyed?'
  );
  console.log('-'.repeat(66));

  let grandLow = 0;
  let grandHigh = 0;
  for (const m of modelsCfg.models) {
    const route = modelsCfg.routes[m.route];
    const keyed = Boolean(env[route.apiKeyEnv]);
    let low = 0;
    let high = 0;
    for (const t of taskProfile) {
      const inCost = (t.inputTokens / 1e6) * m.pricing.in_per_mtok;
      low += runs * (inCost + (t.outLow / 1e6) * m.pricing.out_per_mtok);
      high += runs * (inCost + (t.outHigh / 1e6) * m.pricing.out_per_mtok);
    }
    grandLow += low;
    grandHigh += high;
    console.log(
      m.label.padEnd(18) +
        String(m.pricing.in_per_mtok).padEnd(7) +
        String(m.pricing.out_per_mtok).padEnd(8) +
        fmt(low).padStart(8) +
        '  ' +
        fmt(high).padStart(8) +
        '   ' +
        (keyed ? 'yes' : 'NO KEY')
    );
  }
  console.log('-'.repeat(66));
  console.log(
    'TOTAL'.padEnd(33) + fmt(grandLow).padStart(8) + '  ' + fmt(grandHigh).padStart(8)
  );
  console.log(
    `\n${tasks.length} tasks × ${modelsCfg.models.length} models × ${runs} runs = ${
      tasks.length * modelsCfg.models.length * runs
    } API calls`
  );
  console.log(
    'Low band = reference-sized output only. High band = + reasoning tokens.\n'
  );
}

main();
