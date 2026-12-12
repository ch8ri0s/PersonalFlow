// SPDX-License-Identifier: EUPL-1.2
/**
 * Model-free checks for the plain-language evaluation set (Story 91.6).
 *
 * The model-backed run (`npm run eval:nl-query`) needs a local Ollama and
 * never runs on the PR path; this file pins the scorer, the aggregation
 * (pass@1 and pass^k, Story 84.3's method), the gate, and the shape of the
 * committed cases, gate and results.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import {
  aggregate,
  checkGate,
  expectedTerms,
  normalize,
  scorePlan,
} from '../../../eval/nl-query/score.mjs';
import {
  compareVersions,
  parseArgs,
  recordRefusal,
  selectCases,
  type EvalCase,
  type Trial,
} from '../../../eval/nl-query/args';
import {
  enforceGate,
  hostInfo,
  inSequence,
  MAX_CONSECUTIVE_UNAVAILABLE,
  preflight,
  ProviderUnavailableError,
  recordingExecutor,
  rescoreTrials,
  runTrial,
} from '../../../eval/nl-query/run';
import type { GenerationPort } from '../../../src/services/ai/GenerationPort';
import { NLQueryService } from '../../../src/services/kg/intelligence/NLQueryService';
import { findLookupTerm } from '../../../src/services/kg/intelligence/nl-query-lookup';
import { questionFitsContext } from '../../../src/services/kg/intelligence/nl-query-prompts';
import {
  ALLOWED_ENTITY_TYPES,
  ALLOWED_QUERY_TYPES,
  ALLOWED_RELATION_TYPES,
} from '../../../src/services/kg/intelligence/nl-query-types';
import {
  OLLAMA_ALTERNATIVE_MODEL,
  OLLAMA_DEFAULT_MODEL,
  OLLAMA_MIN_VERSION,
  OLLAMA_NUM_CTX,
  OLLAMA_THINK,
} from '../../../src/services/ai/ollamaConfig';

const evalRoot = path.resolve(__dirname, '../../../eval/nl-query');
const readJson = (file: string) =>
  JSON.parse(fs.readFileSync(path.join(evalRoot, file), 'utf8'));

const LANGS = ['en', 'fr', 'de'] as const;

describe('scorePlan', () => {
  const worksAt = {
    query_types: ['graph'],
    company: 'Nestlé',
    relation_types: ['works_at', null],
  };

  it('passes a graph plan whose company filter matches, accents ignored', () => {
    const plan = {
      query_type: 'graph',
      search_terms: ['employees'],
      entity_types: ['Contact'],
      filters: { company_name: 'Nestle' },
    };
    expect(scorePlan(plan, worksAt, 'en')).toEqual({ pass: true, reasons: [] });
  });

  it('accepts the company as a Company seed with an explicit relation', () => {
    const plan = {
      query_type: 'graph',
      search_terms: ['Swiss', 'Re'],
      entity_types: ['Company', 'Contact'],
      filters: { relation_type: 'works_at' },
    };
    expect(scorePlan(plan, { ...worksAt, company: 'Swiss Re' }, 'fr')).toEqual({
      pass: true,
      reasons: [],
    });
  });

  it('fails a search-term company the executor would not seed or would traverse wholesale', () => {
    const seedContacts = {
      query_type: 'graph',
      search_terms: ['Nestlé'],
      entity_types: ['Contact'],
      filters: {},
    };
    expect(scorePlan(seedContacts, worksAt, 'en').reasons).toEqual([
      'company:not_a_seed_type',
      'relation_type:null',
    ]);
  });

  it('accepts a null relation only on the company_name path, where it means works_at', () => {
    const formerly = { ...worksAt, relation_types: ['formerly_at'] };
    const plan = {
      query_type: 'graph',
      search_terms: ['Nestlé'],
      entity_types: ['Contact'],
      filters: { company_name: 'Nestlé' },
    };
    expect(scorePlan(plan, formerly, 'en').reasons).toEqual([
      'relation_type:null',
    ]);
  });

  it('fails a day filter the case does not ask for', () => {
    const plan = {
      query_type: 'graph',
      search_terms: ['x'],
      entity_types: ['Contact'],
      filters: { company_name: 'Nestlé', last_interaction_before_days: 30 },
    };
    expect(scorePlan(plan, worksAt, 'en').reasons).toEqual(['days:unexpected']);
  });

  it('names every failed check', () => {
    const plan = {
      query_type: 'fts',
      search_terms: ['people'],
      entity_types: ['Note'],
      filters: { relation_type: 'knows' },
    };
    const expectations = {
      ...worksAt,
      entity_types_include: ['Contact'],
      terms_any: ['acme'],
      days: [170, 190],
    };
    expect(scorePlan(plan, expectations, 'en').reasons).toEqual([
      'query_type:fts',
      'entity_types:missing_Contact',
      'company:missing',
      'terms:missing',
      'days:none',
    ]);
    expect(
      scorePlan(plan, { relation_types: ['tagged_with'] }, 'en').reasons
    ).toEqual(['relation_type:knows']);
  });

  it('fails when there is no plan', () => {
    expect(scorePlan(null, worksAt, 'en')).toEqual({
      pass: false,
      reasons: ['no_plan'],
    });
  });

  it('checks the day window inclusively', () => {
    const base = {
      query_type: 'fts',
      search_terms: ['x'],
      entity_types: ['Contact'],
    };
    const days = { days: [170, 190] };
    const at = (n: number) =>
      scorePlan(
        { ...base, filters: { last_interaction_before_days: n } },
        days,
        'en'
      );
    expect(at(170).pass).toBe(true);
    expect(at(190).pass).toBe(true);
    expect(at(169).reasons).toEqual(['days:169']);
    expect(at(191).pass).toBe(false);
  });

  it('reads per-language expected terms', () => {
    const terms = { en: ['bank'], fr: ['banque'] };
    expect(expectedTerms(terms, 'fr')).toEqual(['banque']);
    expect(expectedTerms(terms, 'de')).toEqual([]);
    expect(expectedTerms(['x'], 'de')).toEqual(['x']);
    expect(expectedTerms(undefined, 'en')).toBeNull();
    const plan = {
      query_type: 'semantic',
      search_terms: ['Banque privée'],
      entity_types: ['Contact'],
    };
    expect(scorePlan(plan, { terms_any: terms }, 'fr').pass).toBe(true);
    expect(scorePlan(plan, { terms_any: terms }, 'de').reasons).toEqual([
      'terms:missing',
    ]);
  });

  it('normalizes case, accents and whitespace', () => {
    expect(normalize('  Zoë   LEFÈVRE ')).toBe('zoe lefevre');
  });
});

describe('aggregate', () => {
  const trial = (case_id: string, lang: string, pass: boolean) => ({
    model: 'm',
    lang,
    case_id,
    pass,
  });

  it('reports pass@1 over trials and pass^k over cases', () => {
    const metrics = aggregate([
      trial('a', 'en', true),
      trial('a', 'en', true),
      trial('b', 'en', true),
      trial('b', 'en', false),
      trial('a', 'fr', false),
      trial('a', 'fr', false),
    ]);
    expect(metrics.m.en).toEqual({
      pass_at_1: 0.75,
      pass_hat_k: 0.5,
      trials: 4,
      cases: 2,
    });
    expect(metrics.m.fr).toEqual({
      pass_at_1: 0,
      pass_hat_k: 0,
      trials: 2,
      cases: 1,
    });
    expect(metrics.m.all).toEqual({
      pass_at_1: 0.5,
      pass_hat_k: 0.3333,
      trials: 6,
      cases: 3,
    });
  });
});

describe('checkGate', () => {
  const metrics = {
    m: {
      all: { pass_at_1: 0.8, pass_hat_k: 0.5 },
      en: { pass_at_1: 0.9, pass_hat_k: 0.7 },
      de: { pass_at_1: 0.7, pass_hat_k: 0.4 },
    },
  };

  it('passes when the overall metric reaches the threshold', () => {
    expect(
      checkGate(metrics, {
        model: 'm',
        metric: 'pass_at_1',
        threshold: 0.8,
        per_language: false,
        langs: [],
      })
    ).toEqual({
      pass: true,
      failures: [],
    });
  });

  it('fails each language under the threshold when per_language is set', () => {
    const verdict = checkGate(metrics, {
      model: 'm',
      metric: 'pass_at_1',
      threshold: 0.75,
      per_language: true,
      langs: ['en', 'fr', 'de'],
    });
    expect(verdict.pass).toBe(false);
    expect(verdict.failures).toEqual([
      'm fr: no pass_at_1',
      'm de: pass_at_1 0.7 < 0.75',
    ]);
  });

  it('fails closed on a missing model or metric', () => {
    expect(
      checkGate(metrics, {
        model: 'x',
        metric: 'pass_at_1',
        threshold: 0,
        per_language: false,
        langs: [],
      }).pass
    ).toBe(false);
    expect(
      checkGate(metrics, {
        model: 'm',
        metric: 'nope',
        threshold: 0,
        per_language: false,
        langs: [],
      }).failures
    ).toEqual(['m all: no nope']);
  });
});

describe('committed evaluation set', () => {
  const { cases } = readJson('cases.json');

  it('has unique ids and the same intent in en, fr and de', () => {
    const ids = cases.map((c: { id: string }) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(cases.length).toBeGreaterThanOrEqual(20);
    for (const c of cases) {
      expect(Object.keys(c.questions).sort()).toEqual([...LANGS].sort());
    }
  });

  it('only expects values the shipped plan schema allows', () => {
    for (const { expect: e } of cases) {
      for (const q of e.query_types ?? [])
        expect(ALLOWED_QUERY_TYPES).toContain(q);
      for (const t of e.entity_types_include ?? [])
        expect(ALLOWED_ENTITY_TYPES).toContain(t);
      for (const r of e.relation_types ?? []) {
        if (r !== null) expect(ALLOWED_RELATION_TYPES).toContain(r);
      }
      if (e.terms_any && !Array.isArray(e.terms_any)) {
        expect(Object.keys(e.terms_any).sort()).toEqual([...LANGS].sort());
      }
    }
  });

  it('reaches the model: no question is a lookup or over the context budget', () => {
    for (const c of cases) {
      for (const lang of LANGS) {
        expect(findLookupTerm(c.questions[lang])).toBeNull();
        expect(questionFitsContext(c.questions[lang])).toBe(true);
      }
    }
  });
});

describe('committed gate and results', () => {
  let gate: ReturnType<typeof readJson>;
  let results: ReturnType<typeof readJson>;
  beforeAll(() => {
    gate = readJson('gate.json');
    results = readJson('results.json');
  });

  it('gates pass@1 per language with a threshold in (0, 1]', () => {
    expect(gate.metric).toBe('pass_at_1');
    expect(gate.per_language).toBe(true);
    expect(gate.threshold).toBeGreaterThan(0);
    expect(gate.threshold).toBeLessThanOrEqual(1);
  });

  it('matches the committed set and the pinned constants (rerun when they change)', () => {
    const { cases } = readJson('cases.json');
    const rerun =
      'stale results.json: rerun npm run eval:nl-query -- --k 20 --record';
    expect(results.cases, rerun).toBe(cases.length);
    expect(results.k, rerun).toBeGreaterThanOrEqual(5);
    expect([...results.langs].sort(), rerun).toEqual([...LANGS].sort());
    expect(results.think, rerun).toBe(OLLAMA_THINK.query);
    expect(results.num_ctx, rerun).toBe(OLLAMA_NUM_CTX);
    expect(results.min_ollama_version, rerun).toBe(OLLAMA_MIN_VERSION);
    expect(Object.keys(results.metrics), rerun).toEqual(
      expect.arrayContaining([OLLAMA_DEFAULT_MODEL, OLLAMA_ALTERNATIVE_MODEL])
    );
  });

  it('records both pinned models in every language', () => {
    for (const model of [OLLAMA_DEFAULT_MODEL, OLLAMA_ALTERNATIVE_MODEL]) {
      expect(Object.keys(results.metrics)).toContain(model);
      for (const lang of [...LANGS, 'all']) {
        expect(results.metrics[model][lang].trials).toBe(
          lang === 'all'
            ? results.k * results.cases * LANGS.length
            : results.k * results.cases
        );
      }
    }
  });

  it('the recorded default model clears the committed gate', () => {
    const verdict = checkGate(results.metrics, {
      ...gate,
      model: OLLAMA_DEFAULT_MODEL,
      langs: [...LANGS],
    });
    expect(verdict).toEqual({ pass: true, failures: [] });
  });
});

describe('runner preflight and arguments', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const answer = (body: unknown) =>
    Promise.resolve({ ok: true, status: 200, json: async () => body });

  it('stops before any trial when Ollama is not reachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('fetch failed'))
    );
    await expect(preflight([OLLAMA_DEFAULT_MODEL])).rejects.toThrow(
      /Ollama is not reachable at .*Start Ollama and rerun/
    );
  });

  it('stops with the pull command when a tag is not pulled', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        answer(
          url.endsWith('/api/version') ? { version: '0.40.21' } : { models: [] }
        )
      )
    );
    await expect(preflight([OLLAMA_DEFAULT_MODEL])).rejects.toThrow(
      `Run: ollama pull ${OLLAMA_DEFAULT_MODEL}`
    );
  });

  it('records the Ollama version and each model digest', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        answer(
          url.endsWith('/api/version')
            ? { version: '0.40.21' }
            : { models: [{ name: OLLAMA_DEFAULT_MODEL, digest: 'abc' }] }
        )
      )
    );
    await expect(preflight([OLLAMA_DEFAULT_MODEL])).resolves.toEqual({
      ollama_version: '0.40.21',
      digests: { [OLLAMA_DEFAULT_MODEL]: 'abc' },
    });
  });

  it('describes the host the numbers come from', () => {
    expect(hostInfo()).toEqual({
      platform: `${process.platform} ${process.arch}`,
      cpu: expect.any(String),
      memory_gb: expect.any(Number),
    });
  });

  it('defaults to both pinned tags, k=10, every language, gate on', () => {
    expect(parseArgs([])).toEqual({
      k: 10,
      models: [OLLAMA_DEFAULT_MODEL, OLLAMA_ALTERNATIVE_MODEL],
      langs: ['en', 'fr', 'de'],
      caseIds: undefined,
      record: false,
      gate: true,
      rescore: undefined,
    });
  });

  it('warns but still runs below the minimum Ollama version', async () => {
    const write = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        answer(
          url.endsWith('/api/version')
            ? { version: '0.1.0' }
            : { models: [{ name: OLLAMA_DEFAULT_MODEL, digest: 'abc' }] }
        )
      )
    );
    await expect(preflight([OLLAMA_DEFAULT_MODEL])).resolves.toMatchObject({
      ollama_version: '0.1.0',
    });
    expect(write).toHaveBeenCalledWith(
      expect.stringContaining(`below OLLAMA_MIN_VERSION ${OLLAMA_MIN_VERSION}`)
    );
    write.mockRestore();
  });

  it('compares dotted versions numerically', () => {
    expect(compareVersions('0.40.21', '0.40.0')).toBe(1);
    expect(compareVersions('0.9.0', '0.40.0')).toBe(-1);
    expect(compareVersions('0.40.0', '0.40.0')).toBe(0);
    expect(compareVersions('1.0.0-rc1', '1.0.0')).toBe(0);
  });

  it('parses flags and rejects unknown values', () => {
    expect(
      parseArgs([
        '--k',
        '20',
        '--models',
        'default',
        '--langs',
        'fr',
        '--cases',
        'a,b',
        '--record',
        '--no-gate',
      ])
    ).toEqual({
      k: 20,
      models: [OLLAMA_DEFAULT_MODEL],
      langs: ['fr'],
      caseIds: ['a', 'b'],
      record: true,
      gate: false,
      rescore: undefined,
    });
    expect(parseArgs(['--models', 'default,default']).models).toEqual([
      OLLAMA_DEFAULT_MODEL,
    ]);
    expect(parseArgs(['--rescore', 'out/latest.json']).rescore).toBe(
      'out/latest.json'
    );
    expect(() => parseArgs(['--k'])).toThrow('--k needs a value');
    expect(() => parseArgs(['--k', '--record'])).toThrow('--k needs a value');
    expect(() => parseArgs(['--models', ','])).toThrow(
      '--models needs a value'
    );
    expect(() => parseArgs(['--k', '0'])).toThrow('--k must be >= 1');
    expect(() => parseArgs(['--models', 'qwen3.5:4b'])).toThrow(
      /default and\/or alternative/
    );
    expect(() => parseArgs(['--langs', 'it'])).toThrow('unknown language it');
  });
});

describe('record and case selection', () => {
  const full = {
    k: 5,
    models: [OLLAMA_DEFAULT_MODEL, OLLAMA_ALTERNATIVE_MODEL],
    langs: ['en', 'fr', 'de'],
    caseIds: undefined,
  };

  it('records only full runs with k >= 5', () => {
    expect(recordRefusal(full)).toBeNull();
    expect(recordRefusal({ ...full, caseIds: ['a'] })).toBe('a --cases subset');
    expect(recordRefusal({ ...full, langs: ['en'] })).toBe('a --langs subset');
    expect(recordRefusal({ ...full, models: [OLLAMA_DEFAULT_MODEL] })).toBe(
      'a --models subset'
    );
    expect(recordRefusal({ ...full, k: 4 })).toBe('k below 5');
  });

  it('rejects unknown case ids instead of shrinking the set', () => {
    const all = [{ id: 'a' }, { id: 'b' }] as EvalCase[];
    expect(selectCases(all, undefined)).toBe(all);
    expect(selectCases(all, ['b'])).toEqual([{ id: 'b' }]);
    expect(() => selectCases(all, ['b', 'typo'])).toThrow(
      'unknown case id(s): typo'
    );
  });
});

describe('enforceGate', () => {
  const gate = { metric: 'pass_at_1', threshold: 0.75, per_language: true }; // fixture value, not gate.json
  const rates = (value: number) =>
    Object.fromEntries(
      [...LANGS, 'all'].map((lang) => [lang, { pass_at_1: value }])
    );
  const fullRun = {
    gate: true,
    models: [OLLAMA_DEFAULT_MODEL, OLLAMA_ALTERNATIVE_MODEL],
    langs: [...LANGS],
    caseIds: undefined,
  };

  it('exits 1 below the threshold and 0 at it', () => {
    const below = enforceGate(
      { [OLLAMA_DEFAULT_MODEL]: rates(0.74) },
      gate,
      fullRun
    );
    expect(below.exitCode).toBe(1);
    expect(below.message).toContain('SM-L4 gate FAILED');
    expect(
      enforceGate({ [OLLAMA_DEFAULT_MODEL]: rates(0.75) }, gate, fullRun)
        .exitCode
    ).toBe(0);
  });

  it('binds the default model, not the alternative', () => {
    const metrics = {
      [OLLAMA_DEFAULT_MODEL]: rates(0.5),
      [OLLAMA_ALTERNATIVE_MODEL]: rates(0.99),
    };
    expect(enforceGate(metrics, gate, fullRun).exitCode).toBe(1);
  });

  it('does not check on --no-gate, without the default model, or on a subset', () => {
    const metrics = { [OLLAMA_DEFAULT_MODEL]: rates(0) };
    expect(enforceGate(metrics, gate, { ...fullRun, gate: false })).toEqual({
      exitCode: 0,
      message: 'Gate not checked (--no-gate).',
    });
    expect(
      enforceGate(metrics, gate, {
        ...fullRun,
        models: [OLLAMA_ALTERNATIVE_MODEL],
      }).message
    ).toContain('did not run');
    expect(
      enforceGate(metrics, gate, { ...fullRun, langs: ['en'] }).message
    ).toContain('subset run');
    expect(
      enforceGate(metrics, gate, { ...fullRun, caseIds: ['a'] }).exitCode
    ).toBe(0);
  });
});

describe('runTrial over the shipped NLQueryService', () => {
  const evalCase: EvalCase = {
    id: 'works-at-company',
    questions: {
      en: 'Who works at Nestlé?',
      fr: 'Qui travaille chez Nestlé ?',
      de: 'Wer arbeitet bei Nestlé?',
    },
    expect: {
      query_types: ['graph'],
      company: 'Nestlé',
      relation_types: ['works_at', null],
    },
  };
  const goodPlan = {
    query_type: 'graph',
    search_terms: ['Nestlé'],
    entity_types: ['Contact'],
    filters: { company_name: 'Nestlé' },
  };

  function contextWith(generateObject: GenerationPort['generateObject']) {
    const port = {
      generateText: vi.fn(),
      generateObject,
      classifySender: vi.fn(),
    } as unknown as GenerationPort;
    const { executor, take } = recordingExecutor();
    return { model: 'm', service: new NLQueryService(port, executor), take };
  }

  it('scores a valid plan, then a schema failure as no_plan (no stale plan)', async () => {
    const generateObject = vi
      .fn()
      .mockResolvedValueOnce({ output: goodPlan })
      .mockResolvedValue({ output: null, error: 'bad' });
    const ctx = contextWith(generateObject as GenerationPort['generateObject']);
    const first = await runTrial(ctx, evalCase, 'en', 1);
    expect(first).toMatchObject({ pass: true, reasons: [], plan: goodPlan });
    const second = await runTrial(ctx, evalCase, 'en', 2);
    expect(second).toMatchObject({
      pass: false,
      reasons: ['no_plan:NL_QUERY_PARSE_ERROR'],
      plan: null,
      error_code: 'NL_QUERY_PARSE_ERROR',
    });
  });

  it('scores a question the lookup pre-route takes as lookup_route', async () => {
    const generateObject = vi.fn();
    const ctx = contextWith(generateObject as GenerationPort['generateObject']);
    const phone: EvalCase = {
      ...evalCase,
      questions: { ...evalCase.questions, en: 'who has +41 79 123 45 67' },
    };
    const trial = await runTrial(ctx, phone, 'en', 1);
    expect(trial).toMatchObject({ pass: false, reasons: ['lookup_route'] });
    expect(generateObject).not.toHaveBeenCalled();
  });

  it('throws ProviderUnavailableError when the service says no provider', async () => {
    const ctx = contextWith(vi.fn() as GenerationPort['generateObject']);
    ctx.service = {
      query: vi.fn().mockResolvedValue({
        success: false,
        error_code: 'NL_QUERY_NO_PROVIDER',
      }),
    } as unknown as NLQueryService;
    await expect(runTrial(ctx, evalCase, 'fr', 1)).rejects.toBeInstanceOf(
      ProviderUnavailableError
    );
    expect(MAX_CONSECUTIVE_UNAVAILABLE).toBeGreaterThan(1);
  });
});

describe('rescoreTrials', () => {
  const cases = [
    {
      id: 'a',
      questions: { en: 'q', fr: 'q', de: 'q' },
      expect: { query_types: ['fts'] },
    },
  ] as EvalCase[];
  const base: Trial = {
    model: 'm',
    lang: 'en',
    case_id: 'a',
    trial: 1,
    pass: true,
    reasons: [],
    latency_ms: 1,
    plan: {
      query_type: 'graph',
      search_terms: ['x'],
      entity_types: ['Contact'],
    },
  };

  it('re-applies the current scorer to recorded plans and keeps no-plan trials', () => {
    const noPlan = { ...base, plan: null, pass: false, reasons: ['no_plan:X'] };
    expect(rescoreTrials([base, noPlan], cases)).toEqual([
      { ...base, pass: false, reasons: ['query_type:graph'] },
      noPlan,
    ]);
  });

  it('fails on a recorded case that is no longer in the set', () => {
    expect(() => rescoreTrials([{ ...base, case_id: 'gone' }], cases)).toThrow(
      'recorded case gone is not in cases.json'
    );
  });
});

describe('inSequence', () => {
  it('runs steps one after the other, in order, and stops at the first error', async () => {
    const log: string[] = [];
    let running = 0;
    const step = async (item: number) => {
      running += 1;
      expect(running).toBe(1);
      await Promise.resolve();
      log.push(`done ${item}`);
      running -= 1;
      if (item === 2) throw new Error('stop');
    };
    await expect(inSequence([1, 2, 3], step)).rejects.toThrow('stop');
    expect(log).toEqual(['done 1', 'done 2']);
  });
});
