// SPDX-License-Identifier: EUPL-1.2
/**
 * Runner for the prompt eval harness (Story 51.1).
 *
 * 1. Preflight: verifies the Gemma model is cached locally — the harness is
 *    hermetic (AC6) and must NEVER download. Fails with the actionable
 *    "npm run download-gemma" message otherwise.
 * 2. Runs `promptfoo eval` with telemetry/update checks disabled and writes
 *    the raw results to out/latest.json. promptfoo's non-zero "some
 *    assertions failed" exit code is expected for a baseline (the whole
 *    point is to measure imperfect prompts) and is not treated as an error.
 * 3. Aggregates named metrics and writes out/latest-metrics.json on every
 *    run; with --write-baseline it also (re)writes baselines/baseline.json
 *    — the committed ratchet floor consumed by Story 51.7 (AC4).
 */
import { spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const evalRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(evalRoot, '../..');

const MODEL_ID = 'onnx-community/gemma-3-1b-it-ONNX';
// Not bit-reproducible on a 1B q4 model even at temperature 0.1 (AC8);
// 51.7's ratchet must treat baseline ± tolerance as "no regression".
const METRIC_TOLERANCE = 0.05;

function assertModelCached() {
  const modelDir = path.join(repoRoot, 'models', MODEL_ID);
  const onnxDir = path.join(modelDir, 'onnx');
  const ok =
    fs.existsSync(path.join(modelDir, 'config.json')) &&
    fs.existsSync(path.join(modelDir, 'tokenizer.json')) &&
    fs.existsSync(onnxDir) &&
    fs.readdirSync(onnxDir).some((f) => f.endsWith('.onnx'));
  if (!ok) {
    console.error(
      `\n✖ Local model cache incomplete for ${MODEL_ID} at ${modelDir}.\n` +
        `  The eval harness never downloads models (hermetic, AC6).\n` +
        `  Run the model download first:\n\n    npm run download-gemma\n`
    );
    process.exit(1);
  }
}

function runPromptfoo() {
  const outDir = path.join(evalRoot, 'out');
  fs.mkdirSync(outDir, { recursive: true });
  const result = spawnSync(
    process.execPath,
    [
      // Headless shim: resolve 'electron' to the eval stub before the
      // provider pulls in the shipped services' logger chain (see
      // register-electron-stub.mjs).
      '--import',
      path.join(evalRoot, 'scripts', 'register-electron-stub.mjs'),
      path.join(repoRoot, 'node_modules', 'promptfoo', 'dist', 'src', 'main.js'),
      'eval',
      '-c',
      path.join(evalRoot, 'promptfooconfig.yaml'),
      '-o',
      path.join(outDir, 'latest.json'),
      '-j',
      '1',
      '--no-cache',
    ],
    {
      cwd: repoRoot,
      stdio: 'inherit',
      env: {
        ...process.env,
        PROMPTFOO_DISABLE_TELEMETRY: '1',
        PROMPTFOO_DISABLE_UPDATE: '1',
        PROMPTFOO_DISABLE_SHARING: '1',
      },
    }
  );
  // Exit codes: promptfoo signals assertion failures via non-zero exit.
  // Only a missing results file means the run itself broke.
  if (!fs.existsSync(path.join(outDir, 'latest.json'))) {
    console.error(`\n✖ promptfoo eval produced no results (exit ${result.status}).`);
    process.exit(result.status ?? 1);
  }
}

function aggregateMetrics() {
  const raw = JSON.parse(
    fs.readFileSync(path.join(evalRoot, 'out', 'latest.json'), 'utf8')
  );
  const results = raw.results?.results ?? raw.results ?? [];
  const sums = new Map();
  for (const r of results) {
    const named = r.namedScores ?? r.gradingResult?.namedScores ?? {};
    for (const [name, score] of Object.entries(named)) {
      const acc = sums.get(name) ?? { sum: 0, count: 0 };
      acc.sum += Number(score) || 0;
      acc.count += 1;
      sums.set(name, acc);
    }
  }
  const metrics = {};
  for (const [name, { sum, count }] of sums) {
    metrics[name] = { score: Number((sum / count).toFixed(4)), fixtures: count };
  }
  return { metrics, totalResults: results.length };
}

function main() {
  const writeBaseline = process.argv.includes('--write-baseline');

  assertModelCached();
  runPromptfoo();

  const { metrics, totalResults } = aggregateMetrics();
  if (totalResults === 0 || Object.keys(metrics).length === 0) {
    console.error('\n✖ No named metric scores found in eval output.');
    process.exit(1);
  }

  const gitSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot })
    .toString()
    .trim();
  const artifact = {
    model: `${MODEL_ID} (dtype: q4)`,
    git_sha: gitSha,
    generated_at: new Date().toISOString(),
    fixtures_total: totalResults,
    metrics,
    tolerance: METRIC_TOLERANCE,
    notes:
      'Macro-averaged named-metric scores from eval/prompts/promptfooconfig.yaml. ' +
      'Scores within ±tolerance of this floor are NOT regressions (1B q4 model, ' +
      'sampling pinned to the shipped temperature=0.1 but not bit-reproducible). ' +
      'Consumed by the Story 51.7 nightly ratchet.',
  };

  fs.writeFileSync(
    path.join(evalRoot, 'out', 'latest-metrics.json'),
    JSON.stringify(artifact, null, 2) + '\n'
  );

  console.log('\n=== Prompt eval metrics ===');
  for (const [name, { score, fixtures }] of Object.entries(metrics)) {
    console.log(`  ${name.padEnd(32)} ${score}  (${fixtures} fixtures)`);
  }

  if (writeBaseline) {
    const baselinePath = path.join(evalRoot, 'baselines', 'baseline.json');
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
    fs.writeFileSync(baselinePath, JSON.stringify(artifact, null, 2) + '\n');
    console.log(`\nBaseline written: ${path.relative(repoRoot, baselinePath)}`);
  } else {
    console.log(
      '\nRun metrics written to eval/prompts/out/latest-metrics.json ' +
        '(use `npm run eval:prompts:baseline` to update the committed ratchet floor).'
    );
  }
}

main();
