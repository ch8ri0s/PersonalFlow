// SPDX-License-Identifier: EUPL-1.2
/**
 * Types, flags and selection rules of the plain-language evaluation runner
 * (Story 91.6). Pure: no Ollama, no file system. See run.ts and README.md.
 */
import {
  OLLAMA_ALTERNATIVE_MODEL,
  OLLAMA_DEFAULT_MODEL,
} from '../../src/services/ai/ollamaConfig';
import type { KGQueryPlan } from '../../src/services/kg/intelligence/nl-query-types';

export type Lang = 'en' | 'fr' | 'de';

export interface EvalCase {
  id: string;
  questions: Record<Lang, string>;
  expect: Record<string, unknown>;
}

export interface Trial {
  model: string;
  lang: Lang;
  case_id: string;
  trial: number;
  pass: boolean;
  reasons: string[];
  latency_ms: number;
  plan: KGQueryPlan | null;
  error_code?: string;
}

export const LANGS: readonly Lang[] = ['en', 'fr', 'de'];

export interface RunArgs {
  k: number;
  models: string[];
  langs: Lang[];
  caseIds: string[] | undefined;
  record: boolean;
  gate: boolean;
  rescore: string | undefined;
}

export function parseArgs(argv: string[]): RunArgs {
  const value = (flag: string): string | undefined => {
    const i = argv.indexOf(flag);
    if (i < 0) return undefined;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      throw new Error(`${flag} needs a value`);
    }
    return next;
  };
  const list = (flag: string): string[] | undefined => {
    const raw = value(flag);
    if (raw === undefined) return undefined;
    const items = [
      ...new Set(
        raw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      ),
    ];
    if (items.length === 0) throw new Error(`${flag} needs a value`);
    return items;
  };
  const k = Number(value('--k') ?? '10');
  if (!Number.isInteger(k) || k < 1) throw new Error('--k must be >= 1');
  const modelKeys = list('--models') ?? ['default', 'alternative'];
  const models = modelKeys.map((key) => {
    if (key === 'default') return OLLAMA_DEFAULT_MODEL;
    if (key === 'alternative') return OLLAMA_ALTERNATIVE_MODEL;
    throw new Error(`--models takes default and/or alternative, got ${key}`);
  });
  const langs = (list('--langs') ?? [...LANGS]) as Lang[];
  for (const lang of langs) {
    if (!LANGS.includes(lang)) throw new Error(`unknown language ${lang}`);
  }
  return {
    k,
    models,
    langs,
    caseIds: list('--cases'),
    record: argv.includes('--record'),
    gate: !argv.includes('--no-gate'),
    rescore: value('--rescore'),
  };
}

/** Minimum trials per case for a run that may overwrite results.json. */
export const MIN_RECORD_K = 5;

/** Why a run may not be recorded (subset or too few trials), or null. */
export function recordRefusal(args: {
  k: number;
  models: string[];
  langs: string[];
  caseIds: string[] | undefined;
}): string | null {
  if (args.caseIds) return 'a --cases subset';
  if (LANGS.some((lang) => !args.langs.includes(lang))) {
    return 'a --langs subset';
  }
  if (
    !args.models.includes(OLLAMA_DEFAULT_MODEL) ||
    !args.models.includes(OLLAMA_ALTERNATIVE_MODEL)
  ) {
    return 'a --models subset';
  }
  if (args.k < MIN_RECORD_K) return `k below ${MIN_RECORD_K}`;
  return null;
}

/** Reject `--cases` ids that are not in the set (a typo must not shrink it). */
export function selectCases(all: EvalCase[], ids: string[] | undefined) {
  if (!ids) return all;
  const unknown = ids.filter((id) => !all.some((c) => c.id === id));
  if (unknown.length > 0) {
    throw new Error(`unknown case id(s): ${unknown.join(', ')}`);
  }
  return all.filter((c) => ids.includes(c.id));
}

/** Numeric dotted-version comparison (pre-release suffixes ignored). */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) =>
    v.split(/[.+-]/, 3).map((n) => Number.parseInt(n, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0);
    if (diff !== 0) return Math.sign(diff);
  }
  return 0;
}
