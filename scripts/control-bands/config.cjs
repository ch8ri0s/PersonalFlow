// SPDX-License-Identifier: EUPL-1.2
/**
 * bands.yaml loading and validation. Every problem is collected and thrown
 * together as one ConfigError; an unknown key at any level is a problem (a
 * typo such as `windw:` must not silently fall back to a default — there are
 * no defaults). Tiers `diagnose` (2σ) and `propose` (3σ) are declared but
 * not implemented, so `wired: true` on them is rejected.
 */
const fs = require('node:fs');
const yaml = require('js-yaml');
const { RULES } = require('./stats.cjs');

class ConfigError extends Error {
  constructor(problems) {
    super(`invalid control-bands config:\n  - ${problems.join('\n  - ')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

const SOURCES = {
  workflow_daily_pass_rate: 'workflow',
  workflow_run_outcome: 'workflow',
  merged_pr_cycle_hours: 'base',
};
const TOP_KEYS = ['version', 'history_days', 'infra', 'metrics'];
const INFRA_KEYS = [
  'zero_step_max_seconds',
  'suspect_failure_max_seconds',
  'queue_timeout_hours',
];
const POSITIVE_INTS = ['window', 'min_baseline', 'min_sample'];
const METRIC_KEYS = [
  'description',
  'source',
  'workflow',
  'base',
  'event',
  'direction',
  ...POSITIVE_INTS,
  'min_sigma',
  'scale',
  'rules',
  'tiers',
];
const TIERS = {
  log: { action: 'log', keys: ['action', 'wired', 'note'], wirable: true },
  diagnose: {
    action: 'diagnose',
    keys: ['action', 'wired', 'note', 'mode', 'tools'],
    wirable: false,
  },
  propose: {
    action: 'propose',
    keys: ['action', 'wired', 'note', 'routes'],
    wirable: false,
  },
};

const isMapping = (v) =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const isPositiveInt = (v) => Number.isInteger(v) && v > 0;
const isPositiveNumber = (v) =>
  typeof v === 'number' && Number.isFinite(v) && v > 0;
const isStringList = (v) =>
  Array.isArray(v) && v.every((s) => typeof s === 'string');

function unknownKeys(where, obj, allowed, problems) {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) problems.push(`${where}: unknown key "${key}"`);
  }
}

function checkInfra(infra, problems) {
  if (!isMapping(infra)) return problems.push('infra: must be a mapping');
  unknownKeys('infra', infra, INFRA_KEYS, problems);
  for (const key of INFRA_KEYS) {
    if (!isPositiveNumber(infra[key]))
      problems.push(`infra.${key}: must be a positive number`);
  }
}

function checkTier(where, name, tier, problems) {
  const spec = TIERS[name];
  if (!isMapping(tier)) return problems.push(`${where}: must be a mapping`);
  unknownKeys(where, tier, spec.keys, problems);
  if (tier.action !== spec.action)
    problems.push(`${where}.action: must be "${spec.action}"`);
  if (typeof tier.wired !== 'boolean')
    problems.push(`${where}.wired: must be true or false`);
  if (tier.wired === true && !spec.wirable) {
    problems.push(
      `${where}.wired: tier "${name}" is not implemented yet — must be false`
    );
  }
  for (const list of ['tools', 'routes']) {
    if (tier[list] !== undefined && !isStringList(tier[list])) {
      problems.push(`${where}.${list}: must be a list of strings`);
    }
  }
}

function checkTiers(where, tiers, problems) {
  if (!isMapping(tiers)) return problems.push(`${where}: must be a mapping`);
  unknownKeys(where, tiers, Object.keys(TIERS), problems);
  for (const name of Object.keys(TIERS)) {
    if (tiers[name] === undefined) problems.push(`${where}.${name}: missing`);
    else checkTier(`${where}.${name}`, name, tiers[name], problems);
  }
}

function checkNumbers(where, m, problems) {
  for (const key of POSITIVE_INTS) {
    if (!isPositiveInt(m[key]))
      problems.push(`${where}.${key}: must be a positive integer`);
  }
  if (
    isPositiveInt(m.window) &&
    isPositiveInt(m.min_baseline) &&
    m.min_baseline > m.window
  ) {
    problems.push(
      `${where}.min_baseline: must not exceed window (${m.window})`
    );
  }
  if (typeof m.min_sigma !== 'number' || !(m.min_sigma >= 0)) {
    problems.push(`${where}.min_sigma: must be a number >= 0`);
  }
}

function checkRules(where, rules, problems) {
  if (!isStringList(rules) || rules.length === 0) {
    return problems.push(
      `${where}.rules: must be a non-empty list of rule ids`
    );
  }
  for (const id of rules) {
    if (!RULES[id])
      problems.push(
        `${where}.rules: unknown rule "${id}" (known: ${Object.keys(RULES).join(', ')})`
      );
  }
}

function checkMetric(name, m, problems) {
  const where = `metrics.${name}`;
  if (!isMapping(m)) return problems.push(`${where}: must be a mapping`);
  unknownKeys(where, m, METRIC_KEYS, problems);
  const needs = SOURCES[m.source];
  if (!needs)
    problems.push(
      `${where}.source: must be one of ${Object.keys(SOURCES).join(', ')}`
    );
  else if (typeof m[needs] !== 'string' || !m[needs])
    problems.push(`${where}.${needs}: required for source ${m.source}`);
  if (m.event !== undefined && typeof m.event !== 'string')
    problems.push(`${where}.event: must be a string`);
  if (typeof m.description !== 'string')
    problems.push(`${where}.description: must be a string`);
  if (!['low', 'high'].includes(m.direction))
    problems.push(`${where}.direction: must be "low" or "high"`);
  if (!['linear', 'log'].includes(m.scale))
    problems.push(`${where}.scale: must be "linear" or "log"`);
  checkNumbers(where, m, problems);
  checkRules(where, m.rules, problems);
  checkTiers(`${where}.tiers`, m.tiers, problems);
}

/** Validate a parsed config; returns it unchanged or throws ConfigError. */
function validateConfig(cfg) {
  const problems = [];
  if (!isMapping(cfg))
    throw new ConfigError(['config: the document must be a mapping']);
  // Top-level `x-*` keys only hold YAML anchors (the shared tier block),
  // as in docker-compose; they are not read. Nowhere else is a key ignored.
  const topLevel = Object.fromEntries(
    Object.entries(cfg).filter(([k]) => !k.startsWith('x-'))
  );
  unknownKeys('config', topLevel, TOP_KEYS, problems);
  if (cfg.version !== 1) problems.push('version: must be 1');
  if (!isPositiveInt(cfg.history_days))
    problems.push('history_days: must be a positive integer');
  checkInfra(cfg.infra, problems);
  if (!isMapping(cfg.metrics) || Object.keys(cfg.metrics).length === 0) {
    problems.push('metrics: must be a non-empty mapping');
  } else {
    for (const [name, m] of Object.entries(cfg.metrics))
      checkMetric(name, m, problems);
  }
  if (problems.length) throw new ConfigError(problems);
  return cfg;
}

/** Read, parse (YAML; JSON is a subset) and validate a config file. */
function loadConfig(file) {
  let parsed;
  try {
    // CORE_SCHEMA: plain data only (no timestamps, no custom tags).
    parsed = yaml.load(fs.readFileSync(file, 'utf8'), {
      schema: yaml.CORE_SCHEMA,
    });
  } catch (error) {
    throw new ConfigError([`${file}: ${error.message.split('\n')[0]}`]);
  }
  return validateConfig(parsed);
}

module.exports = { ConfigError, validateConfig, loadConfig };
