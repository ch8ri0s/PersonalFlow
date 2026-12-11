// SPDX-License-Identifier: EUPL-1.2
/**
 * Scoring for the plain-language evaluation set (Story 91.6, SM-L4).
 *
 * Pure and model-free: the runner (run.ts) records the plan the shipped
 * NLQueryService produced for each trial; this module decides pass/fail per
 * trial and aggregates Story 84.3's numbers per model and language:
 *
 * - pass@1: passed trials / all trials (the SM-L4 metric);
 * - pass^k: cases whose k trials ALL passed / cases (84.3's reliability bar).
 *
 * A trial passes only when NLQueryExecutor would answer the question with the
 * plan (see `scoreCompany` for the two graph paths). A trial with no plan
 * (schema failure after the shipped retry, or an error) fails.
 */

/** Lowercase, NFD with combining marks stripped, collapsed whitespace. */
export function normalize(text) {
  return String(text)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * `terms_any` may be a list or a per-language map of lists. Returns null when
 * there is no term expectation, and [] when a map omits the language (the
 * check then fails instead of being skipped).
 */
export function expectedTerms(termsAny, lang) {
  if (!termsAny) return null;
  if (Array.isArray(termsAny)) return termsAny;
  return termsAny[lang] ?? [];
}

/**
 * The company, read the way NLQueryExecutor.executeGraph reads the plan:
 *
 * - `company_name` set: it searches Company entities by that name and
 *   traverses `relation_type` incoming (default `works_at` when null), so the
 *   relation must be one the case accepts (null allowed where listed);
 * - company only in `search_terms`: it seeds FTS over the joined terms
 *   restricted to `entity_types` and traverses `relation_type` both ways
 *   (every relation when null), so `Company` must be a seed type and the
 *   relation must be explicit.
 */
function scoreCompany(plan, expect, reasons) {
  const company = normalize(expect.company);
  const relation = plan.filters?.relation_type ?? null;
  const accepted = expect.relation_types ?? [null];
  if (normalize(plan.filters?.company_name ?? '').includes(company)) {
    if (!accepted.includes(relation)) reasons.push(`relation_type:${relation}`);
    return;
  }
  if (!normalize((plan.search_terms ?? []).join(' ')).includes(company)) {
    reasons.push('company:missing');
    return;
  }
  if (!(plan.entity_types ?? []).includes('Company')) {
    reasons.push('company:not_a_seed_type');
  }
  if (relation === null || !accepted.includes(relation)) {
    reasons.push(`relation_type:${relation}`);
  }
}

function scoreRelation(plan, expect, reasons) {
  const relation = plan.filters?.relation_type ?? null;
  if (!expect.relation_types.includes(relation)) {
    reasons.push(`relation_type:${relation}`);
  }
}

function scoreDays(plan, expect, reasons) {
  const days = plan.filters?.last_interaction_before_days;
  if (!expect.days) {
    // The executor drops every hit without an older interaction.
    if (days !== undefined && days !== null) reasons.push('days:unexpected');
    return;
  }
  const [min, max] = expect.days;
  if (typeof days !== 'number' || days < min || days > max) {
    reasons.push(`days:${days ?? 'none'}`);
  }
}

/**
 * Score one plan against one case's `expect` for a language.
 * @returns {{ pass: boolean, reasons: string[] }} reasons name each failed check
 */
export function scorePlan(plan, expect, lang) {
  if (!plan) return { pass: false, reasons: ['no_plan'] };
  const reasons = [];

  if (expect.query_types && !expect.query_types.includes(plan.query_type)) {
    reasons.push(`query_type:${plan.query_type}`);
  }
  for (const type of expect.entity_types_include ?? []) {
    if (!(plan.entity_types ?? []).includes(type)) {
      reasons.push(`entity_types:missing_${type}`);
    }
  }
  if (expect.company) {
    scoreCompany(plan, expect, reasons);
  } else if (expect.relation_types) {
    scoreRelation(plan, expect, reasons);
  }
  const terms = expectedTerms(expect.terms_any, lang);
  if (terms) {
    const text = normalize((plan.search_terms ?? []).join(' '));
    if (!terms.some((term) => text.includes(normalize(term)))) {
      reasons.push('terms:missing');
    }
  }
  scoreDays(plan, expect, reasons);
  return { pass: reasons.length === 0, reasons };
}

function rate(numerator, denominator) {
  return denominator === 0 ? 0 : Number((numerator / denominator).toFixed(4));
}

/**
 * Aggregate trials into per-model, per-language and overall rates.
 * @param {Array<{ model: string, lang: string, case_id: string, pass: boolean }>} trials
 */
export function aggregate(trials) {
  const groups = new Map();
  for (const trial of trials) {
    for (const lang of [trial.lang, 'all']) {
      const key = `${trial.model}\u0000${lang}`;
      const group = groups.get(key) ?? {
        model: trial.model,
        lang,
        passed: 0,
        trials: 0,
        cases: new Map(),
      };
      group.trials += 1;
      if (trial.pass) group.passed += 1;
      const caseKey = `${trial.case_id}\u0000${trial.lang}`;
      group.cases.set(
        caseKey,
        (group.cases.get(caseKey) ?? true) && trial.pass
      );
      groups.set(key, group);
    }
  }
  const result = {};
  for (const group of groups.values()) {
    const allPassed = [...group.cases.values()].filter(Boolean).length;
    result[group.model] ??= {};
    result[group.model][group.lang] = {
      pass_at_1: rate(group.passed, group.trials),
      pass_hat_k: rate(allPassed, group.cases.size),
      trials: group.trials,
      cases: group.cases.size,
    };
  }
  return result;
}

/**
 * Release gate: the gate's metric for its model must reach the threshold
 * overall, and in every language of `gate.langs` when `per_language` is set
 * (a language with no result fails, so a subset run never passes).
 * @returns {{ pass: boolean, failures: string[] }}
 */
export function checkGate(metrics, gate) {
  const failures = [];
  const byLang = metrics[gate.model];
  if (!byLang)
    return { pass: false, failures: [`no results for ${gate.model}`] };
  const langs = ['all', ...(gate.per_language ? gate.langs : [])];
  for (const lang of langs) {
    const observed = byLang[lang]?.[gate.metric];
    if (typeof observed !== 'number' || !Number.isFinite(observed)) {
      failures.push(`${gate.model} ${lang}: no ${gate.metric}`);
    } else if (observed < gate.threshold) {
      failures.push(
        `${gate.model} ${lang}: ${gate.metric} ${observed} < ${gate.threshold}`
      );
    }
  }
  return { pass: failures.length === 0, failures };
}
