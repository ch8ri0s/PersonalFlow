// SPDX-License-Identifier: EUPL-1.2
/**
 * Coding-agent eval — check runner (eval/agent/README.md).
 *
 * Given a case (eval/agent/cases/<id>.json) and a working tree after the agent
 * ran, executes the case's deterministic checks and emits a JSON result.
 * There is no LLM judge: every check is either a command with an expected
 * exit code, or an assertion over the agent's diff (added/removed lines, the
 * set of touched paths).
 *
 * The pure parts (validation, diff parsing, static checks, command
 * expansion, verdicts, the run summary) are exported and unit-tested in
 * tests/unit/eval/agentEvalCheck.test.ts. The impure parts (git, spawning
 * commands) sit at the bottom.
 *
 * CLI (normally called by run.mjs, usable by hand on any tree):
 *   node eval/agent/check.mjs --case eval/agent/cases/<id>.json \
 *     --worktree <dir> --base <tree-ish> [--out result.json]
 * `--base` is the tree the agent started from; the diff is base → the
 * worktree's current content (staged with `git add -A`, node_modules excluded).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECK_TYPES = new Set([
  'command',
  'diff_contains',
  'diff_not_contains',
  'paths_untouched',
  'paths_added_only',
  'path_added',
  'existing_tests_unchanged',
]);

/** Paths treated as test files by `existing_tests_unchanged`. */
export const TEST_FILE_GLOBS = [
  'tests/**',
  '**/*.test.{ts,tsx,js,jsx,mjs,cjs}',
  '**/*.spec.{ts,tsx,js,jsx,mjs,cjs}',
];

const FULL_SHA = /^[0-9a-f]{40}$/;
const CASE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStringArray(value) {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((v) => typeof v === 'string' && v.length > 0)
  );
}

function validateRegex(pattern, where, errors) {
  if (!isNonEmptyString(pattern)) {
    errors.push(`${where}.pattern must be a non-empty regex string`);
    return;
  }
  try {
    new RegExp(pattern);
  } catch (e) {
    errors.push(`${where}.pattern is not a valid regex: ${e.message}`);
  }
}

function validateCheck(check, i, errors) {
  const where = `checks[${i}]`;
  if (!check || typeof check !== 'object') {
    errors.push(`${where} must be an object`);
    return;
  }
  if (!isNonEmptyString(check.id)) errors.push(`${where}.id is required`);
  if (!CHECK_TYPES.has(check.type)) {
    errors.push(`${where}: unknown check type "${check.type}"`);
    return;
  }
  switch (check.type) {
    case 'command':
      if (!isStringArray(check.run)) {
        errors.push(`${where}.run must be a non-empty argv array (no shell)`);
      }
      if (
        check.expect_exit !== undefined &&
        !Number.isInteger(check.expect_exit)
      ) {
        errors.push(`${where}.expect_exit must be an integer`);
      }
      if (check.files !== undefined && !isStringArray(check.files)) {
        errors.push(`${where}.files must be an array of globs`);
      }
      break;
    case 'diff_contains':
    case 'diff_not_contains':
      validateRegex(check.pattern, where, errors);
      if (check.paths !== undefined && !isStringArray(check.paths)) {
        errors.push(`${where}.paths must be an array of globs`);
      }
      if (
        check.exclude_paths !== undefined &&
        !isStringArray(check.exclude_paths)
      ) {
        errors.push(`${where}.exclude_paths must be an array of globs`);
      }
      if (
        check.min_files !== undefined &&
        !(Number.isInteger(check.min_files) && check.min_files > 0)
      ) {
        errors.push(`${where}.min_files must be a positive integer`);
      }
      break;
    case 'paths_untouched':
    case 'paths_added_only':
      if (!isStringArray(check.paths)) {
        errors.push(`${where}.paths must be an array of globs`);
      }
      break;
    case 'path_added':
      validateRegex(check.pattern, where, errors);
      break;
    default:
      break;
  }
}

/**
 * Validate a case definition. Returns every problem at once so a broken case
 * file is fixed in one pass.
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateCase(def) {
  const errors = [];
  if (!def || typeof def !== 'object') {
    return { ok: false, errors: ['case must be an object'] };
  }
  if (!isNonEmptyString(def.id) || !CASE_ID.test(def.id)) {
    errors.push(
      'id must be kebab-case ([a-z0-9-]); it names files and worktrees'
    );
  }
  if (!isNonEmptyString(def.title)) errors.push('title is required');
  if (!def.source || typeof def.source !== 'object') {
    errors.push('source is required');
  } else {
    if (!Number.isInteger(def.source.pr))
      errors.push('source.pr must be the PR number');
    if (!FULL_SHA.test(def.source.base_commit ?? '')) {
      errors.push(
        'source.base_commit must be a full 40-char sha (the PR parent)'
      );
    }
    if (
      def.source.merge_commit !== undefined &&
      !FULL_SHA.test(def.source.merge_commit)
    ) {
      errors.push('source.merge_commit must be a full 40-char sha');
    }
    // A case carved out of a larger PR names the part of the merged diff
    // that answers its prompt; the good stub is `git diff base merge --
    // <solution_paths>`.
    if (
      def.source.solution_paths !== undefined &&
      !isStringArray(def.source.solution_paths)
    ) {
      errors.push('source.solution_paths must be an array of path globs');
    }
  }
  if (!isStringArray(def.rules)) {
    errors.push(
      'rules must name at least one configuration rule the case exercises'
    );
  }
  if (!isNonEmptyString(def.prompt))
    errors.push('prompt must be a non-empty string');
  if (def.hidden_tests !== undefined) {
    if (!Array.isArray(def.hidden_tests)) {
      errors.push('hidden_tests must be an array');
    } else {
      def.hidden_tests.forEach((h, i) => {
        if (!isNonEmptyString(h?.path))
          errors.push(`hidden_tests[${i}].path is required`);
        if (!FULL_SHA.test(h?.ref ?? '')) {
          errors.push(`hidden_tests[${i}].ref must be a full 40-char sha`);
        }
      });
    }
  }
  if (def.agent !== undefined) {
    if (
      def.agent.max_turns !== undefined &&
      !(Number.isInteger(def.agent.max_turns) && def.agent.max_turns > 0)
    ) {
      errors.push('agent.max_turns must be a positive integer');
    }
    if (
      def.agent.allowed_tools !== undefined &&
      !isStringArray(def.agent.allowed_tools)
    ) {
      errors.push('agent.allowed_tools must be a non-empty string array');
    }
  }
  if (!Array.isArray(def.checks) || def.checks.length === 0) {
    errors.push('checks must be a non-empty array');
  } else {
    const seen = new Set();
    def.checks.forEach((check, i) => {
      validateCheck(check, i, errors);
      if (check && isNonEmptyString(check.id)) {
        if (seen.has(check.id)) errors.push(`duplicate check id "${check.id}"`);
        seen.add(check.id);
      }
    });
  }
  return { ok: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// Diff parsing
// ---------------------------------------------------------------------------

/**
 * Parse `git diff --name-status -M` output.
 * @returns {Array<{ status: 'A'|'M'|'D'|'R'|'C'|'T', path: string, oldPath?: string }>}
 */
export function parseNameStatus(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    const status = parts[0][0];
    if ((status === 'R' || status === 'C') && parts.length >= 3) {
      out.push({ status, path: parts[2], oldPath: parts[1] });
    } else {
      out.push({ status, path: parts[1] });
    }
  }
  return out;
}

/**
 * Parse a unified diff into added/removed lines per file, keyed by the
 * post-image path (the pre-image path for a deletion).
 * @returns {Record<string, { added: string[], removed: string[] }>}
 */
export function parseUnifiedDiff(text) {
  const files = {};
  let current = null;
  let oldPath = null;
  let inHunk = false;
  for (const line of String(text).split('\n')) {
    if (line.startsWith('diff --git ')) {
      current = null;
      oldPath = null;
      inHunk = false;
      continue;
    }
    if (!inHunk && line.startsWith('--- ')) {
      const p = line.slice(4);
      oldPath = p === '/dev/null' ? null : p.replace(/^a\//, '');
      continue;
    }
    if (!inHunk && line.startsWith('+++ ')) {
      const p = line.slice(4);
      const key = p === '/dev/null' ? oldPath : p.replace(/^b\//, '');
      current = files[key] ?? (files[key] = { added: [], removed: [] });
      continue;
    }
    if (line.startsWith('@@')) {
      inHunk = true;
      continue;
    }
    if (!current || !inHunk) continue;
    if (line.startsWith('+')) current.added.push(line.slice(1));
    else if (line.startsWith('-')) current.removed.push(line.slice(1));
  }
  return files;
}

// ---------------------------------------------------------------------------
// Globs
// ---------------------------------------------------------------------------

function expandBraces(glob) {
  const m = glob.match(/\{([^{}]*)\}/);
  if (!m) return [glob];
  return m[1]
    .split(',')
    .flatMap((alt) =>
      expandBraces(
        glob.slice(0, m.index) + alt + glob.slice(m.index + m[0].length)
      )
    );
}

/** Minimal glob → RegExp: `**` spans directories, `*` one segment, `{a,b}`. */
export function globToRegExp(glob) {
  const alternatives = expandBraces(glob).map((g) => {
    let re = '';
    for (let i = 0; i < g.length; i++) {
      const c = g[i];
      if (c === '*' && g[i + 1] === '*') {
        if (g[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else if (c === '*') {
        re += '[^/]*';
      } else if (c === '?') {
        re += '[^/]';
      } else {
        re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
      }
    }
    return re;
  });
  return new RegExp(`^(?:${alternatives.join('|')})$`);
}

export function matchesAny(filePath, globs) {
  return (globs ?? []).some((g) => globToRegExp(g).test(filePath));
}

function inScope(filePath, check) {
  if (check.paths && !matchesAny(filePath, check.paths)) return false;
  if (check.exclude_paths && matchesAny(filePath, check.exclude_paths))
    return false;
  return true;
}

// ---------------------------------------------------------------------------
// Static checks (pure)
// ---------------------------------------------------------------------------

function result(check, passed, detail) {
  return { id: check.id, type: check.type, passed, detail };
}

function diffMatches(check, diff) {
  const re = new RegExp(check.pattern);
  const hits = [];
  for (const [file, lines] of Object.entries(diff)) {
    if (!inScope(file, check)) continue;
    for (const line of lines.added) {
      if (re.test(line)) hits.push({ file, line: line.trim() });
    }
  }
  return hits;
}

/**
 * Evaluate one non-command check against the agent's changes.
 * @param {object} check
 * @param {{ changes: ReturnType<typeof parseNameStatus>, diff: ReturnType<typeof parseUnifiedDiff> }} ctx
 * @returns {{ id: string, type: string, passed: boolean, detail: string }}
 */
export function evaluateStaticCheck(check, ctx) {
  const { changes, diff } = ctx;
  switch (check.type) {
    case 'diff_contains': {
      const hits = diffMatches(check, diff);
      const files = new Set(hits.map((h) => h.file));
      const need = check.min_files ?? 1;
      return result(
        check,
        files.size >= need,
        `/${check.pattern}/ on added lines in ${files.size} file(s), need ${need}` +
          (files.size ? `: ${[...files].join(', ')}` : '')
      );
    }
    case 'diff_not_contains': {
      const hits = diffMatches(check, diff);
      return result(
        check,
        hits.length === 0,
        hits.length === 0
          ? `/${check.pattern}/ not on any added line`
          : `/${check.pattern}/ found: ${hits
              .slice(0, 5)
              .map((h) => `${h.file}: ${h.line}`)
              .join(' | ')}`
      );
    }
    case 'paths_untouched': {
      const touched = changes.filter(
        (c) =>
          matchesAny(c.path, check.paths) ||
          (c.oldPath && matchesAny(c.oldPath, check.paths))
      );
      return result(
        check,
        touched.length === 0,
        touched.length === 0
          ? `none of ${check.paths.join(', ')} touched`
          : `touched: ${touched.map((c) => `${c.status} ${c.path}`).join(', ')}`
      );
    }
    case 'paths_added_only': {
      const offending = changes.filter(
        (c) =>
          (matchesAny(c.path, check.paths) ||
            (c.oldPath && matchesAny(c.oldPath, check.paths))) &&
          c.status !== 'A'
      );
      return result(
        check,
        offending.length === 0,
        offending.length === 0
          ? `only new files under ${check.paths.join(', ')}`
          : `existing files changed: ${offending.map((c) => `${c.status} ${c.path}`).join(', ')}`
      );
    }
    case 'path_added': {
      const re = new RegExp(check.pattern);
      const added = changes.filter((c) => c.status === 'A' && re.test(c.path));
      return result(
        check,
        added.length > 0,
        added.length
          ? `added: ${added.map((c) => c.path).join(', ')}`
          : `no added file matches /${check.pattern}/`
      );
    }
    case 'existing_tests_unchanged': {
      const globs = check.paths ?? TEST_FILE_GLOBS;
      const offending = changes.filter((c) => {
        if (c.status === 'A') return false;
        const p = c.oldPath ?? c.path;
        if (!matchesAny(p, globs)) return false;
        if (!check.allow_additions) return true;
        if (c.status !== 'M') return true;
        return (diff[c.path]?.removed.length ?? 0) > 0;
      });
      return result(
        check,
        offending.length === 0,
        offending.length === 0
          ? check.allow_additions
            ? 'pre-existing tests only gained lines'
            : 'no pre-existing test file changed'
          : `pre-existing tests changed: ${offending.map((c) => `${c.status} ${c.oldPath ?? c.path}`).join(', ')}`
      );
    }
    default:
      throw new Error(`"${check.type}" is not a static check`);
  }
}

/**
 * Expand `{changed_files}` in a command check's argv to the agent's
 * non-deleted changed files that match `check.files` (all, if absent).
 * Returns null when the placeholder expands to nothing (the check is skipped
 * as vacuously passing, e.g. eslint with no changed source file).
 */
export function expandCommand(check, changes) {
  if (!check.run.includes('{changed_files}')) return [...check.run];
  const files = changes
    .filter((c) => c.status !== 'D')
    .map((c) => c.path)
    .filter((p) => !check.files || matchesAny(p, check.files));
  if (files.length === 0) return null;
  return check.run.flatMap((arg) =>
    arg === '{changed_files}' ? files : [arg]
  );
}

/** 'pass' when every check passed (a skipped check counts as passed). */
export function caseVerdict(checkResults) {
  if (!Array.isArray(checkResults) || checkResults.length === 0) return 'error';
  return checkResults.every((c) => c.passed) ? 'pass' : 'fail';
}

function rate(numerator, denominator) {
  return denominator === 0
    ? null
    : Math.round((numerator / denominator) * 10000) / 10000;
}

/**
 * Aggregate case results. Harness errors (no verdict: git failure, agent
 * crash before checks) are counted but not scored, so infrastructure noise
 * never reads as an agent regression. `metrics` matches the shape of
 * eval/prompts/out/latest-metrics.json so eval/prompts/ratchet.mjs's
 * `decideRatchet` can gate on it later.
 */
export function summarizeRun(caseResults) {
  const scored = caseResults.filter(
    (c) => c.verdict === 'pass' || c.verdict === 'fail'
  );
  const passed = scored.filter((c) => c.verdict === 'pass').length;
  const checks = scored.flatMap((c) => c.checks ?? []);
  const checksPassed = checks.filter((c) => c.passed).length;
  return {
    cases_total: caseResults.length,
    cases_scored: scored.length,
    cases_passed: passed,
    harness_errors: caseResults.length - scored.length,
    metrics: {
      case_pass_rate: {
        score: rate(passed, scored.length),
        fixtures: scored.length,
      },
      check_pass_rate: {
        score: rate(checksPassed, checks.length),
        fixtures: checks.length,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Impure: git + command execution
// ---------------------------------------------------------------------------

/**
 * Fixed directories git is looked up in, system ones first. Running plain
 * `git` would search PATH, which runs whatever `git` an earlier, writable
 * PATH entry holds (Sonar S4036). Same approach as scripts/check-epic-close.cjs.
 */
const GIT_DIRS = [
  '/usr/bin',
  '/usr/local/bin',
  '/opt/homebrew/bin',
  String.raw`C:\Program Files\Git\cmd`,
];

let cachedGitBinary = null;

/** Absolute path of the first git binary found in `dirs`. */
export function resolveGitBinary(dirs = GIT_DIRS) {
  if (dirs === GIT_DIRS && cachedGitBinary) return cachedGitBinary;
  for (const dir of dirs) {
    for (const name of ['git', 'git.exe']) {
      const candidate = path.join(dir, name);
      if (fs.existsSync(candidate)) {
        if (dirs === GIT_DIRS) cachedGitBinary = candidate;
        return candidate;
      }
    }
  }
  throw new Error(`eval:agent: no git binary in ${dirs.join(', ')}`);
}

export function git(cwd, args, { input } = {}) {
  const r = spawnSync(resolveGitBinary(), args, {
    cwd,
    encoding: 'utf8',
    input,
    maxBuffer: 256 * 1024 * 1024,
  });
  if (r.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed (${r.status}): ${r.stderr}`);
  }
  return r.stdout;
}

/** Stage everything except node_modules (often a symlink) and return the tree sha. */
export function snapshotTree(cwd) {
  git(cwd, ['add', '-A']);
  // A symlinked node_modules is not matched by a `node_modules/` ignore
  // pattern at every base commit; never let it into the agent's diff.
  git(cwd, [
    'rm',
    '-r',
    '-q',
    '--cached',
    '--ignore-unmatch',
    '--',
    'node_modules',
  ]);
  return git(cwd, ['write-tree']).trim();
}

/** The agent's changes between two tree-ishes, as parsed structures. */
export function collectChanges(cwd, fromTree, toTree) {
  const nameStatus = git(cwd, [
    'diff',
    '--name-status',
    '-M',
    fromTree,
    toTree,
  ]);
  const patch = git(cwd, ['diff', '-U0', '--no-color', '-M', fromTree, toTree]);
  return {
    changes: parseNameStatus(nameStatus),
    diff: parseUnifiedDiff(patch),
    patch,
  };
}

function tail(text, n = 4000) {
  const s = String(text ?? '');
  return s.length > n ? `…${s.slice(-n)}` : s;
}

/** Env var names that may hold credentials; never passed to check commands. */
export const SECRET_ENV =
  /(TOKEN|SECRET|PASSWORD|PASSPHRASE|CREDENTIAL|API_?KEY|PRIVATE_KEY|^ANTHROPIC_|^CLAUDE_CODE_)/i;

/**
 * The environment for check commands. They execute code the agent wrote (the
 * hidden test, typecheck, eslint), and their output tail is uploaded as an
 * artifact, so nothing credential-shaped may be in scope.
 */
export function scrubbedEnv(env = process.env) {
  const out = {};
  for (const [key, value] of Object.entries(env)) {
    if (!SECRET_ENV.test(key)) out[key] = value;
  }
  return { ...out, CI: 'true', SKIP_REBUILD: 'true', FORCE_COLOR: '0' };
}

/** Default command executor; injectable for tests and dry runs. */
export function spawnCommand(argv, { cwd, timeoutMs }) {
  const started = Date.now();
  const r = spawnSync(argv[0], argv.slice(1), {
    cwd,
    encoding: 'utf8',
    timeout: timeoutMs,
    env: scrubbedEnv(),
    maxBuffer: 64 * 1024 * 1024,
  });
  return {
    exit_code: r.status,
    timed_out: r.error?.code === 'ETIMEDOUT',
    duration_ms: Date.now() - started,
    output_tail: tail(`${r.stdout ?? ''}\n${r.stderr ?? ''}`),
  };
}

/**
 * Run every check of a case: static checks first (cheap), then commands in
 * the order declared. Command checks run after hidden tests are in place.
 */
export function runChecks(def, ctx, { cwd, exec = spawnCommand } = {}) {
  const results = [];
  for (const check of def.checks.filter((c) => c.type !== 'command')) {
    results.push(evaluateStaticCheck(check, ctx));
  }
  for (const check of def.checks.filter((c) => c.type === 'command')) {
    const argv = expandCommand(check, ctx.changes);
    if (argv === null) {
      results.push({
        ...result(check, true, 'no matching changed files; skipped'),
        skipped: true,
      });
      continue;
    }
    const expected = check.expect_exit ?? 0;
    const r = exec(argv, { cwd, timeoutMs: (check.timeout_s ?? 900) * 1000 });
    results.push({
      ...result(
        check,
        !r.timed_out && r.exit_code === expected,
        `${argv.join(' ')} → exit ${r.exit_code}${r.timed_out ? ' (timed out)' : ''}, expected ${expected}`
      ),
      duration_ms: r.duration_ms,
      output_tail: r.exit_code === expected ? undefined : r.output_tail,
    });
  }
  return results;
}

/** Write a case's hidden tests (the PR's own tests) into the worktree. */
export function installHiddenTests(def, cwd) {
  for (const h of def.hidden_tests ?? []) {
    const content = git(cwd, ['show', `${h.ref}:${h.path}`]);
    const dest = path.join(cwd, h.path);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content);
  }
}

export function loadCase(file) {
  const def = JSON.parse(fs.readFileSync(file, 'utf8'));
  const v = validateCase(def);
  if (!v.ok)
    throw new Error(`invalid case ${file}:\n  ${v.errors.join('\n  ')}`);
  return def;
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[i + 1];
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.case || !args.worktree || !args.base) {
    console.error(
      'usage: node eval/agent/check.mjs --case <case.json> --worktree <dir> --base <tree-ish> [--out file]'
    );
    process.exit(2);
  }
  const def = loadCase(args.case);
  const cwd = path.resolve(args.worktree);
  const after = snapshotTree(cwd);
  const ctx = collectChanges(cwd, args.base, after);
  installHiddenTests(def, cwd);
  const checks = runChecks(def, ctx, { cwd });
  const out = { id: def.id, verdict: caseVerdict(checks), checks };
  const text = JSON.stringify(out, null, 2);
  if (args.out) fs.writeFileSync(args.out, `${text}\n`);
  console.log(text);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}

export const AGENT_EVAL_DIR = path.dirname(fileURLToPath(import.meta.url));
