// SPDX-License-Identifier: EUPL-1.2
/**
 * Plain-language evaluation runner (Story 91.6, SM-L4 / NFR-CF4).
 *
 * Runs the fixed set in `cases.json` (en, fr, de) through the SHIPPED path:
 * the real `NLQueryService` over the real `OllamaProvider` (AD-29 port), so
 * the shipped system prompt, `<user_question>` wrapper, Zod schema sent as
 * Ollama `format`, single validation retry, `num_ctx` and `think: false`
 * (`OLLAMA_THINK.query`) are all measured, with no copy of any of them here.
 * Only the executor is a stub: it records the plan instead of reading a
 * database, and score.mjs judges the plan.
 *
 * Story 84.3's method: every case runs k times per model (`--k`, default 10;
 * 84.3 asks for about 20), and both pass@1 and pass^k are reported.
 * Temperature is left at the model default, as in production.
 *
 * Needs a local Ollama with the models pulled; never runs on the PR path or
 * on CI runners (no Ollama there). Flags and `--rescore`: see README.md.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OllamaProvider } from '../../src/services/ai/OllamaProvider';
import {
  OLLAMA_BASE_URL,
  OLLAMA_DEFAULT_MODEL,
  OLLAMA_MIN_VERSION,
  OLLAMA_NUM_CTX,
  OLLAMA_THINK,
} from '../../src/services/ai/ollamaConfig';
import type { GenerationPort } from '../../src/services/ai/GenerationPort';
import { NLQueryService } from '../../src/services/kg/intelligence/NLQueryService';
import type { NLQueryExecutor } from '../../src/services/kg/intelligence/NLQueryExecutor';
import type {
  KGQueryPlan,
  NLQueryResult,
} from '../../src/services/kg/intelligence/nl-query-types';
import { aggregate, checkGate, scorePlan } from './score.mjs';
import {
  compareVersions,
  LANGS,
  parseArgs,
  recordRefusal,
  selectCases,
  type EvalCase,
  type Lang,
  type RunArgs,
  type Trial,
} from './args';

const evalRoot = path.dirname(fileURLToPath(import.meta.url));

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(path.join(evalRoot, file), 'utf8')) as T;
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

/** Ollama version and the digest of each model under test; fails early. */
export async function preflight(models: string[]) {
  let version: string;
  let tags: { models?: Array<{ name: string; digest: string }> };
  try {
    version = (
      (await getJson(`${OLLAMA_BASE_URL}/api/version`)) as {
        version: string;
      }
    ).version;
    tags = (await getJson(`${OLLAMA_BASE_URL}/api/tags`)) as typeof tags;
  } catch (error) {
    throw new Error(
      `Ollama is not reachable at ${OLLAMA_BASE_URL} (${String(error)}). Start Ollama and rerun.`
    );
  }
  const digests: Record<string, string> = {};
  for (const model of models) {
    const found = tags.models?.find((m) => m.name === model);
    if (!found) {
      throw new Error(
        `Model ${model} is not pulled. Run: ollama pull ${model}`
      );
    }
    digests[model] = found.digest;
  }
  if (compareVersions(version, OLLAMA_MIN_VERSION) < 0) {
    process.stderr.write(
      `Warning: Ollama ${version} is below OLLAMA_MIN_VERSION ${OLLAMA_MIN_VERSION}.\n`
    );
  }
  return { ollama_version: version, digests };
}

export function portFor(model: string): GenerationPort {
  const provider = new OllamaProvider(undefined, {
    resolveModel: () => Promise.resolve(model),
    isReady: () => Promise.resolve(true),
  });
  return {
    generateText: (request) => provider.generateText(request),
    generateObject: (request) => provider.generateObject(request),
    classifySender: () => {
      throw new Error('classifySender is not part of the NL query eval');
    },
  };
}

/** What the stub executor saw: a plan, the lookup pre-route, or nothing. */
type RecordedPlan = KGQueryPlan | 'lookup' | null;

/** Records the plan instead of reading a database. */
export function recordingExecutor(): {
  executor: NLQueryExecutor;
  take: () => RecordedPlan;
} {
  let last: RecordedPlan = null;
  const empty = (plan: KGQueryPlan | null): NLQueryResult => ({
    results: [],
    query_plan: plan,
    answered_by: plan ? 'plan' : 'lookup',
    total: 0,
  });
  const executor = {
    execute: (plan: KGQueryPlan) => {
      last = plan;
      return Promise.resolve(empty(plan));
    },
    executeLookup: () => {
      last = 'lookup';
      return Promise.resolve(empty(null));
    },
  } as unknown as NLQueryExecutor;
  return {
    executor,
    take: () => {
      const value = last;
      last = null;
      return value;
    },
  };
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.ceil((p / 100) * sorted.length) - 1
  );
  return sorted[Math.max(0, index)];
}

export interface TrialContext {
  model: string;
  service: NLQueryService;
  take: () => RecordedPlan;
}

/** Thrown when Ollama stops answering; the runner stops after a few in a row. */
export class ProviderUnavailableError extends Error {}

/**
 * One question, one trial: plan through the shipped service, then score.
 * No plan → `no_plan:<error_code>`, so a schema failure (PARSE_ERROR) and a
 * refusal (TOO_LONG) stay apart in the failure summary.
 */
export async function runTrial(
  ctx: TrialContext,
  evalCase: EvalCase,
  lang: Lang,
  trial: number
): Promise<Trial> {
  const started = performance.now();
  const result = await ctx.service.query({ query: evalCase.questions[lang] });
  const latency_ms = Math.round(performance.now() - started);
  const recorded = ctx.take();
  if (result.error_code === 'NL_QUERY_NO_PROVIDER') {
    throw new ProviderUnavailableError(
      `Ollama did not answer (${ctx.model}, ${evalCase.id} ${lang})`
    );
  }
  const plan = recorded === 'lookup' ? null : recorded;
  let reasons: string[];
  if (recorded === 'lookup') {
    reasons = ['lookup_route'];
  } else if (plan) {
    reasons = scorePlan(plan, evalCase.expect, lang).reasons;
  } else {
    reasons = [`no_plan:${result.error_code ?? 'none'}`];
  }
  return {
    model: ctx.model,
    lang,
    case_id: evalCase.id,
    trial,
    pass: reasons.length === 0,
    reasons,
    latency_ms,
    plan,
    ...(result.success ? {} : { error_code: result.error_code }),
  };
}

/** Consecutive unavailable trials after which the run stops. */
export const MAX_CONSECUTIVE_UNAVAILABLE = 3;

/** Run `step` on each item, one after the other (never concurrently). */
export function inSequence<T>(
  items: readonly T[],
  step: (item: T) => Promise<void>
): Promise<void> {
  return items.reduce<Promise<void>>(
    (previous, item) => previous.then(() => step(item)),
    Promise.resolve()
  );
}

async function runModel(
  model: string,
  cases: EvalCase[],
  options: { k: number; langs: Lang[] },
  trials: Trial[]
): Promise<void> {
  const port = portFor(model);
  // Warm-up: load the model so load time stays out of the latency numbers.
  await port.generateText({ task: 'query', prompt: 'ok', maxOutputTokens: 1 });
  const { executor, take } = recordingExecutor();
  const ctx: TrialContext = {
    model,
    service: new NLQueryService(port, executor),
    take,
  };
  const runs = cases.flatMap((evalCase) =>
    options.langs.flatMap((lang) =>
      Array.from({ length: options.k }, (_, i) => ({
        evalCase,
        lang,
        trial: i + 1,
      }))
    )
  );
  let done = 0;
  let unavailable = 0;
  const step = async ({ evalCase, lang, trial }: (typeof runs)[number]) => {
    let result: Trial;
    try {
      result = await runTrial(ctx, evalCase, lang, trial);
      unavailable = 0;
    } catch (error) {
      if (!(error instanceof ProviderUnavailableError)) throw error;
      unavailable += 1;
      if (unavailable >= MAX_CONSECUTIVE_UNAVAILABLE) throw error;
      result = {
        model,
        lang,
        case_id: evalCase.id,
        trial,
        pass: false,
        reasons: ['provider_unavailable'],
        latency_ms: 0,
        plan: null,
        error_code: 'NL_QUERY_NO_PROVIDER',
      };
    }
    trials.push(result);
    done += 1;
    process.stdout.write(
      `\r${model} ${done}/${runs.length} ${evalCase.id} ${lang} #${trial} ${result.pass ? 'pass' : 'FAIL'}    `
    );
  };
  // Strictly one request at a time: latency is measured per request.
  await inSequence(runs, step);
  process.stdout.write('\n');
}

function latencies(trials: Trial[]) {
  const byModel: Record<string, { p50_ms: number; p95_ms: number }> = {};
  for (const model of new Set(trials.map((t) => t.model))) {
    const values = trials
      .filter((t) => t.model === model)
      .map((t) => t.latency_ms);
    byModel[model] = {
      p50_ms: percentile(values, 50),
      p95_ms: percentile(values, 95),
    };
  }
  return byModel;
}

/** Cases that failed at least once, with the failure reasons and counts. */
function failureSummary(trials: Trial[]) {
  const summary: Record<string, Record<string, string>> = {};
  for (const t of trials.filter((x) => !x.pass)) {
    const key = `${t.case_id} ${t.lang}`;
    summary[t.model] ??= {};
    summary[t.model][key] = [summary[t.model][key], t.reasons.join('+')]
      .filter(Boolean)
      .join(', ');
  }
  return summary;
}

interface GateConfig {
  metric: string;
  threshold: number;
  per_language: boolean;
}

/**
 * The release-gate decision: exit code and message. The gate binds the
 * default model over the full set; a run without it, or a subset run, is not
 * a gate run and says so.
 */
export function enforceGate(
  metrics: ReturnType<typeof aggregate>,
  gate: GateConfig,
  args: Pick<RunArgs, 'gate' | 'models' | 'langs' | 'caseIds'>
): { exitCode: number; message: string } {
  if (!args.gate)
    return { exitCode: 0, message: 'Gate not checked (--no-gate).' };
  if (!args.models.includes(OLLAMA_DEFAULT_MODEL)) {
    return {
      exitCode: 0,
      message: `Gate not checked: ${OLLAMA_DEFAULT_MODEL} did not run.`,
    };
  }
  if (args.caseIds || LANGS.some((lang) => !args.langs.includes(lang))) {
    return {
      exitCode: 0,
      message: 'Gate not checked: subset run (--cases or --langs).',
    };
  }
  const verdict = checkGate(metrics, {
    ...gate,
    model: OLLAMA_DEFAULT_MODEL,
    langs: [...LANGS],
  });
  if (!verdict.pass) {
    return {
      exitCode: 1,
      message: `SM-L4 gate FAILED:\n  ${verdict.failures.join('\n  ')}`,
    };
  }
  return {
    exitCode: 0,
    message: `SM-L4 gate passed: ${OLLAMA_DEFAULT_MODEL} ${gate.metric} >= ${gate.threshold} in every language`,
  };
}

/** Re-apply the current scorer to recorded plans (no model call). */
export function rescoreTrials(trials: Trial[], cases: EvalCase[]): Trial[] {
  return trials.map((t) => {
    const evalCase = cases.find((c) => c.id === t.case_id);
    if (!evalCase)
      throw new Error(`recorded case ${t.case_id} is not in cases.json`);
    if (!t.plan) return t;
    const { pass, reasons } = scorePlan(t.plan, evalCase.expect, t.lang);
    return { ...t, pass, reasons };
  });
}

interface HostInfo {
  platform: string;
  cpu: string;
  memory_gb: number;
}

/** The machine the numbers come from (latency depends on it). */
export function hostInfo(): HostInfo {
  return {
    platform: `${process.platform} ${process.arch}`,
    cpu: os.cpus()[0]?.model ?? 'unknown',
    memory_gb: Math.round(os.totalmem() / 1024 ** 3),
  };
}

interface RunMeta {
  date: string;
  host?: HostInfo;
  ollama_version: string;
  model_digests: Record<string, string>;
  k: number;
  langs: Lang[];
  cases: number;
}

function summarize(meta: RunMeta, trials: Trial[]) {
  return {
    ...meta,
    min_ollama_version: OLLAMA_MIN_VERSION,
    num_ctx: OLLAMA_NUM_CTX,
    think: OLLAMA_THINK.query,
    metrics: aggregate(trials),
    latency: latencies(trials),
    failures: failureSummary(trials),
  };
}

function writeOutput(file: string, content: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`);
}

async function collect(
  args: RunArgs,
  cases: EvalCase[]
): Promise<{ meta: RunMeta; trials: Trial[] }> {
  if (args.rescore) {
    const previous = JSON.parse(
      fs.readFileSync(path.resolve(evalRoot, args.rescore), 'utf8')
    ) as RunMeta & { trials: Trial[] };
    const { trials: recorded, ...meta } = previous;
    return { meta, trials: rescoreTrials(recorded, cases) };
  }
  const { ollama_version, digests } = await preflight(args.models);
  const meta: RunMeta = {
    date: new Date().toISOString(),
    host: hostInfo(),
    ollama_version,
    model_digests: digests,
    k: args.k,
    langs: args.langs,
    cases: cases.length,
  };
  const trials: Trial[] = [];
  try {
    // One model at a time: two resident models would contend for memory.
    await inSequence(args.models, (model) =>
      runModel(model, cases, args, trials)
    );
  } catch (error) {
    // Keep what ran: a 20-minute run is not thrown away by one late error.
    writeOutput(path.join(evalRoot, 'out', 'partial.json'), {
      ...meta,
      trials,
    });
    throw error;
  }
  return { meta, trials };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const refusal = args.record && !args.rescore ? recordRefusal(args) : null;
  if (refusal)
    throw new Error(`--record refuses ${refusal}: record full runs only`);
  const { cases: allCases } = readJson<{ cases: EvalCase[] }>('cases.json');
  const cases = selectCases(allCases, args.caseIds);

  const { meta, trials } = await collect(args, cases);
  const run = summarize(meta, trials);
  writeOutput(path.join(evalRoot, 'out', 'latest.json'), { ...run, trials });
  if (args.record) writeOutput(path.join(evalRoot, 'results.json'), run);
  process.stdout.write(
    `${JSON.stringify({ metrics: run.metrics, latency: run.latency }, null, 2)}\n`
  );

  const verdict = enforceGate(run.metrics, readJson<GateConfig>('gate.json'), {
    ...args,
    models: Object.keys(run.model_digests),
    langs: run.langs,
  });
  (verdict.exitCode === 0 ? process.stdout : process.stderr).write(
    `${verdict.message}\n`
  );
  process.exitCode = verdict.exitCode;
}

// Run only as the entry script, so tests can import the helpers above.
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await main();
  } catch (error) {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`
    );
    process.exitCode = 1;
  }
}
