// SPDX-License-Identifier: EUPL-1.2
/**
 * Benchmark runner: for each (model × task × run) send the prompt, parse the
 * response, apply it in an isolated sandbox, run the hidden tests, and log
 * everything (pass/fail, latency, tokens, cost, raw output).
 *
 * Usage:
 *   node benchmark/runner/run.mjs [--models=a,b] [--tasks=id1,id2] [--runs=N] [--limit=N]
 *
 * Requires benchmark/.env with the API keys for the routes in use.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  BENCH_ROOT,
  loadEnv,
  loadModelsConfig,
  loadRunnerConfig,
  listTasks,
  loadTask,
  buildPrompt,
} from './lib/config.mjs';
import { callModel } from './lib/providers.mjs';
import { parseFileBlocks } from './lib/parse.mjs';
import { runTaskTests } from './lib/sandbox.mjs';
import { computeCost } from './lib/cost.mjs';

function parseArgs(argv) {
  const args = {};
  for (const a of argv.slice(2)) {
    const m = a.match(/^--([^=]+)=(.*)$/);
    if (m) args[m[1]] = m[2];
    else if (a.startsWith('--')) args[a.slice(2)] = true;
  }
  return args;
}

async function pool(items, concurrency, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function runner() {
    while (next < items.length) {
      const idx = next++;
      results[idx] = await worker(items[idx], idx);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, runner)
  );
  return results;
}

async function main() {
  const args = parseArgs(process.argv);
  const env = { ...loadEnv(), ...process.env };
  const modelsCfg = loadModelsConfig();
  const runnerCfg = loadRunnerConfig();
  const runsPerPair = Number(args.runs ?? runnerCfg.runs_per_pair);

  // Resolve which models can run (key present for their route).
  const wantModels = args.models ? new Set(args.models.split(',')) : null;
  const models = modelsCfg.models.filter((m) => {
    if (wantModels && !wantModels.has(m.key)) return false;
    const route = modelsCfg.routes[m.route];
    const key = env[route.apiKeyEnv];
    if (!key) {
      console.warn(`skip ${m.key}: missing ${route.apiKeyEnv}`);
      return false;
    }
    return true;
  });
  if (models.length === 0) {
    console.error('No runnable models (check benchmark/.env). Aborting.');
    process.exit(1);
  }

  const wantTasks = args.tasks ? new Set(args.tasks.split(',')) : null;
  let tasks = listTasks()
    .map(loadTask)
    .filter((t) => !wantTasks || wantTasks.has(t.meta.id));

  // Build the flat unit list (model × task × run).
  const units = [];
  for (const model of models) {
    for (const task of tasks) {
      for (let run = 1; run <= runsPerPair; run++) {
        units.push({ model, task, run });
      }
    }
  }
  const limited = args.limit ? units.slice(0, Number(args.limit)) : units;

  const resultsDir = path.join(BENCH_ROOT, 'results');
  const rawDir = path.join(resultsDir, 'raw');
  fs.mkdirSync(rawDir, { recursive: true });
  const runsLog = path.join(resultsDir, 'runs.jsonl');
  fs.writeFileSync(runsLog, '');

  console.log(
    `Running ${limited.length} units: ${models.length} models × ${tasks.length} tasks × ${runsPerPair} runs\n`
  );

  let done = 0;
  const records = await pool(limited, runnerCfg.concurrency ?? 2, async (unit) => {
    const { model, task, run } = unit;
    const route = modelsCfg.routes[model.route];
    const apiKey = env[route.apiKeyEnv];
    const prompt = buildPrompt(task);

    const resp = await callModel(model, route, apiKey, prompt, {
      maxTokens: runnerCfg.max_output_tokens,
      timeoutMs: runnerCfg.task_timeout_ms,
      retry: runnerCfg.retry,
    });

    const rawPath = path.join(rawDir, `${model.key}__${task.meta.id}__run${run}.txt`);
    fs.writeFileSync(rawPath, resp.text || `<<no text; error: ${resp.error}>>`);

    let testResult = { passed: 0, failed: 0, total: 0, ok: false };
    let parseOk = false;
    if (resp.ok && resp.text) {
      const parsed = parseFileBlocks(resp.text, task.meta.editable_files);
      parseOk = parsed.ok;
      if (parsed.ok) {
        testResult = runTaskTests({
          taskDir: task.taskDir,
          files: parsed.files,
          extraContext: task.meta.readonly_context ?? [],
          timeoutMs: runnerCfg.test_timeout_ms,
        });
      } else {
        testResult = { passed: 0, failed: 0, total: 0, ok: false, error: parsed.reason };
      }
    }

    const cost = computeCost(resp.usage, model.pricing);
    const record = {
      model: model.key,
      provider: model.provider,
      task: task.meta.id,
      difficulty: task.meta.difficulty,
      weight: task.meta.weight,
      run,
      api_ok: resp.ok,
      parse_ok: parseOk,
      passed: testResult.ok,
      tests_passed: testResult.passed,
      tests_total: testResult.total,
      latency_ms: resp.latencyMs,
      attempts: resp.attempts,
      input_tokens: resp.usage.inputTokens,
      output_tokens: resp.usage.outputTokens,
      cost_usd: Number(cost.toFixed(6)),
      error: resp.error ?? testResult.error ?? null,
    };
    fs.appendFileSync(runsLog, JSON.stringify(record) + '\n');

    done++;
    const flag = record.passed ? 'PASS' : record.api_ok ? 'fail' : 'ERR ';
    console.log(
      `[${String(done).padStart(3)}/${limited.length}] ${flag} ${model.key.padEnd(16)} ${task.meta.id.padEnd(30)} run${run} ` +
        `(${record.tests_passed}/${record.tests_total}, ${record.latency_ms}ms, $${record.cost_usd.toFixed(4)})`
    );
    return record;
  });

  const totalCost = records.reduce((s, r) => s + r.cost_usd, 0);
  console.log(
    `\nDone. ${records.filter((r) => r.passed).length}/${records.length} passing. Total cost $${totalCost.toFixed(4)}.`
  );
  console.log(`Raw logs: ${runsLog}\nRun \`node benchmark/runner/report.mjs\` to build RESULTS.md.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
