// SPDX-License-Identifier: EUPL-1.2
/**
 * Coding-agent eval — runner (eval/agent/README.md).
 *
 * For each case: create an isolated git worktree at the case's base commit
 * (the PR's parent), overlay the agent configuration under test (CLAUDE.md
 * files, .claude/{skills,agents,commands,hooks,settings.json}, AGENTS.md,
 * REVIEW.md) from `--config-ref` (default HEAD), let the agent work, then run
 * the case's deterministic checks (check.mjs) and clean up.
 *
 * Modes:
 *   node eval/agent/run.mjs --dry-run              validate all cases, print the plan, call nothing
 *   node eval/agent/run.mjs --stub <dir> [--case id]  apply <dir>/<id>.diff instead of the model (free)
 *   node eval/agent/run.mjs [--case id]            real run: `claude -p` (costs money / quota)
 *
 * Options: --config-ref <ref>  --keep (keep worktrees)  --out <dir>
 *          --max-budget-usd <n> (per case, default 3)  --min-pass-rate <0..1>
 *
 * Report-only by default: exit 0 whatever the pass rate. Exit 1 only on a
 * harness error (invalid case, git failure) or when --min-pass-rate is given
 * and missed — that flag is the future gate (README "From scaffold to gate").
 *
 * The agent is injectable (`runCase(def, { agent })`): `claudeAgent` and
 * `stubAgent(dir)` are the two shipped implementations.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  SECRET_ENV,
  caseVerdict,
  collectChanges,
  git,
  installHiddenTests,
  matchesAny,
  runChecks,
  snapshotTree,
  spawnCommand,
  summarizeRun,
  validateCase,
  resolveGitBinary,
} from './check.mjs';

const evalDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(evalDir, '..', '..');

/** Configuration under test: what steers the agent. */
export const OVERLAY_GLOBS = [
  '**/CLAUDE.md',
  'AGENTS.md',
  'REVIEW.md',
  '.claude/settings.json',
  '.claude/skills/**',
  '.claude/agents/**',
  '.claude/commands/**',
  '.claude/hooks/**',
];
const OVERLAY_EXCLUDE = [
  '.claude/worktrees/**',
  '.worktrees/**',
  'node_modules/**',
];

/**
 * The agent's session holds the auth token, and its transcript is written to
 * an uploaded artifact. Replace the literal value of any credential-shaped env
 * var so a transcript that echoes one cannot leak it.
 */
export function redactSecrets(text, env = process.env) {
  let out = String(text);
  for (const [key, value] of Object.entries(env)) {
    if (!SECRET_ENV.test(key)) continue;
    if (typeof value !== 'string' || value.length < 12) continue;
    out = out.split(value).join(`[REDACTED:${key}]`);
  }
  return out;
}

/**
 * Default tool allow-list: read/edit the tree, run the project's own
 * verification commands. No git writes and no package installs. This is a
 * tool allow-list, not a sandbox: the commands it permits run repository code,
 * which can reach the network.
 */
export const DEFAULT_ALLOWED_TOOLS = [
  'Read',
  'Edit',
  'Write',
  'Glob',
  'Grep',
  'Bash(npx vitest:*)',
  'Bash(npm run typecheck:*)',
  'Bash(npx tsc:*)',
  'Bash(npx eslint:*)',
  'Bash(git diff:*)',
  'Bash(git status:*)',
  'Bash(git log:*)',
  'Bash(ls:*)',
];
export const DEFAULT_MAX_TURNS = 40;

/**
 * Which config files to check out from the config ref, and which stale ones
 * (present at the base commit, gone from the config ref) to delete.
 */
export function planOverlay(baseFiles, configFiles, globs = OVERLAY_GLOBS) {
  const isConfig = (p) =>
    matchesAny(p, globs) && !matchesAny(p, OVERLAY_EXCLUDE);
  const checkout = configFiles.filter(isConfig);
  const keep = new Set(checkout);
  const remove = baseFiles.filter((p) => isConfig(p) && !keep.has(p));
  return { checkout, remove };
}

export function buildClaudeArgs({
  prompt,
  maxTurns,
  allowedTools,
  maxBudgetUsd,
}) {
  const args = [
    '-p',
    prompt,
    '--output-format',
    'json',
    '--max-turns',
    String(maxTurns),
    '--allowedTools',
    allowedTools.join(','),
  ];
  if (maxBudgetUsd !== undefined)
    args.push('--max-budget-usd', String(maxBudgetUsd));
  return args;
}

export function parseClaudeOutput(stdout) {
  try {
    const r = JSON.parse(stdout);
    return {
      subtype: r.subtype,
      is_error: Boolean(r.is_error),
      num_turns: r.num_turns,
      duration_ms: r.duration_ms,
      total_cost_usd: r.total_cost_usd,
    };
  } catch {
    return { subtype: 'unparseable_output', is_error: true };
  }
}

/** The real agent: Claude Code, non-interactive. */
export function claudeAgent({ maxBudgetUsd = 3, bin = 'claude' } = {}) {
  return async ({ cwd, def }) => {
    const args = buildClaudeArgs({
      prompt: def.prompt,
      maxTurns: def.agent?.max_turns ?? DEFAULT_MAX_TURNS,
      allowedTools: def.agent?.allowed_tools ?? DEFAULT_ALLOWED_TOOLS,
      maxBudgetUsd,
    });
    const r = spawnSync(bin, args, {
      cwd,
      encoding: 'utf8',
      timeout: (def.agent?.timeout_s ?? 1800) * 1000,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return {
      exit_code: r.status,
      meta: parseClaudeOutput(r.stdout ?? ''),
      raw: redactSecrets(r.stdout ?? ''),
      stderr_tail: redactSecrets(String(r.stderr ?? '').slice(-2000)),
    };
  };
}

/** Free agent: apply a pre-recorded diff from `<dir>/<case-id>.diff`. */
export function stubAgent(dir) {
  return async ({ cwd, def }) => {
    const file = path.resolve(dir, `${def.id}.diff`);
    if (!fs.existsSync(file))
      return { skipped: true, reason: `no stub ${file}` };
    git(cwd, ['apply', '--whitespace=nowarn', file]);
    return {
      exit_code: 0,
      meta: { subtype: 'stub', stub: path.relative(repoRoot, file) },
    };
  };
}

function lsTree(cwd, ref) {
  return git(cwd, ['ls-tree', '-r', '--name-only', ref])
    .split('\n')
    .filter(Boolean);
}

function applyOverlay(cwd, baseCommit, configRef) {
  const plan = planOverlay(lsTree(cwd, baseCommit), lsTree(cwd, configRef));
  if (plan.remove.length) git(cwd, ['rm', '-q', '--', ...plan.remove]);
  // Chunked: a long pathspec list can exceed the argv limit.
  for (let i = 0; i < plan.checkout.length; i += 200) {
    git(cwd, ['checkout', configRef, '--', ...plan.checkout.slice(i, i + 200)]);
  }
  return { checked_out: plan.checkout.length, removed: plan.remove.length };
}

/**
 * Run one case end to end. Never throws: a harness failure becomes an
 * `error` verdict so one broken case cannot hide the others.
 */
export async function runCase(def, opts) {
  const {
    agent,
    configRef = 'HEAD',
    keep = false,
    outDir,
    nodeModules = path.join(repoRoot, 'node_modules'),
    exec = spawnCommand,
    log = console.error,
  } = opts;
  const started = Date.now();
  const configSha = git(repoRoot, ['rev-parse', configRef]).trim();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-agent-eval-'));
  const cwd = path.join(tmp, def.id);
  const record = {
    id: def.id,
    source: def.source,
    config_ref: configSha,
    verdict: 'error',
    checks: [],
  };
  let added = false;
  try {
    log(
      `[${def.id}] worktree at ${def.source.base_commit.slice(0, 9)} → ${cwd}`
    );
    git(repoRoot, ['worktree', 'add', '--detach', cwd, def.source.base_commit]);
    added = true;
    record.overlay = applyOverlay(cwd, def.source.base_commit, configSha);
    if (fs.existsSync(nodeModules))
      fs.symlinkSync(nodeModules, path.join(cwd, 'node_modules'), 'dir');
    const before = snapshotTree(cwd);

    log(`[${def.id}] agent running`);
    const agentResult = await agent({ cwd, def });
    if (agentResult.skipped) {
      record.verdict = 'skipped';
      record.reason = agentResult.reason;
      return record;
    }
    record.agent = { exit_code: agentResult.exit_code, ...agentResult.meta };
    if (outDir && agentResult.raw)
      fs.writeFileSync(
        path.join(outDir, `${def.id}.agent.json`),
        agentResult.raw
      );

    const after = snapshotTree(cwd);
    const ctx = collectChanges(cwd, before, after);
    record.changed_files = ctx.changes.map((c) => `${c.status} ${c.path}`);
    if (outDir)
      fs.writeFileSync(path.join(outDir, `${def.id}.patch`), ctx.patch);

    installHiddenTests(def, cwd);
    log(`[${def.id}] running ${def.checks.length} checks`);
    record.checks = runChecks(def, ctx, { cwd, exec });
    record.verdict = caseVerdict(record.checks);
  } catch (e) {
    record.error = String(e?.message ?? e).slice(0, 4000);
  } finally {
    record.duration_ms = Date.now() - started;
    if (added && !keep) {
      try {
        git(repoRoot, ['worktree', 'remove', '--force', cwd]);
      } catch (e) {
        log(`[${def.id}] worktree cleanup failed: ${e.message}`);
      }
    }
    if (!keep) fs.rmSync(tmp, { recursive: true, force: true });
  }
  return record;
}

function loadCases(only) {
  const dir = path.join(evalDir, 'cases');
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({
      file: path.join(dir, f),
      def: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')),
    }))
    .filter(({ def }) => !only || def.id === only);
}

function commitExists(sha) {
  return (
    spawnSync(resolveGitBinary(), ['cat-file', '-e', `${sha}^{commit}`], {
      cwd: repoRoot,
    }).status === 0
  );
}

function dryRun(cases, configRef) {
  let invalid = 0;
  for (const { file, def } of cases) {
    const v = validateCase(def);
    const problems = [...v.errors];
    if (v.ok) {
      if (`${def.id}.json` !== path.basename(file))
        problems.push('id does not match filename');
      if (!commitExists(def.source.base_commit))
        problems.push(
          `base commit ${def.source.base_commit} not in local clone (fetch-depth 0?)`
        );
      for (const h of def.hidden_tests ?? []) {
        if (
          spawnSync(
            resolveGitBinary(),
            ['cat-file', '-e', `${h.ref}:${h.path}`],
            {
              cwd: repoRoot,
            }
          ).status !== 0
        ) {
          problems.push(`hidden test ${h.ref.slice(0, 9)}:${h.path} not found`);
        }
      }
    }
    console.log(
      `\n${problems.length ? 'INVALID' : 'ok     '} ${def.id ?? path.basename(file)}  (PR #${def.source?.pr})`
    );
    if (problems.length) {
      invalid++;
      problems.forEach((p) => console.log(`  ! ${p}`));
      continue;
    }
    const args = buildClaudeArgs({
      prompt: '<prompt>',
      maxTurns: def.agent?.max_turns ?? DEFAULT_MAX_TURNS,
      allowedTools: def.agent?.allowed_tools ?? DEFAULT_ALLOWED_TOOLS,
      maxBudgetUsd: 3,
    });
    console.log(
      `  worktree : ${def.source.base_commit.slice(0, 12)} + config overlay from ${configRef}`
    );
    console.log(`  rules    : ${def.rules.join('; ')}`);
    console.log(
      `  prompt   : ${def.prompt.replace(/\s+/g, ' ').slice(0, 110)}…`
    );
    console.log(
      `  agent    : claude ${args.map((a) => (a.includes(' ') || a.includes('(') ? JSON.stringify(a) : a)).join(' ')}`
    );
    console.log(
      `  hidden   : ${(def.hidden_tests ?? []).map((h) => h.path).join(', ') || '-'}`
    );
    for (const c of def.checks) {
      const what =
        c.type === 'command'
          ? c.run.join(' ')
          : (c.pattern ?? c.paths?.join(', ') ?? '');
      console.log(`  check    : ${c.id} [${c.type}] ${what}`);
    }
  }
  console.log(
    `\n${cases.length - invalid}/${cases.length} cases valid; no model called.`
  );
  return invalid === 0 ? 0 : 1;
}

function summaryMarkdown(summary, records, mode) {
  const pct = (s) => (s === null ? 'n/a' : `${(s * 100).toFixed(0)}%`);
  const lines = [
    `## Agent config evals (${mode}) — report-only`,
    '',
    `Case pass rate **${pct(summary.metrics.case_pass_rate.score)}** (${summary.cases_passed}/${summary.cases_scored}), ` +
      `check pass rate ${pct(summary.metrics.check_pass_rate.score)}, harness errors ${summary.harness_errors}. ` +
      'A low pass rate does not fail this job yet.',
    '',
    '| Case | PR | Verdict | Failed checks | Turns | Cost (USD) |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const r of records) {
    const failed =
      r.checks
        .filter((c) => !c.passed)
        .map((c) => c.id)
        .join(', ') || (r.error ? `error: ${r.error.slice(0, 80)}` : '-');
    lines.push(
      `| ${r.id} | #${r.source?.pr} | ${r.verdict} | ${failed} | ${r.agent?.num_turns ?? '-'} | ${r.agent?.total_cost_usd ?? '-'} |`
    );
  }
  return `${lines.join('\n')}\n`;
}

function parseArgs(argv) {
  const flags = new Set(['--dry-run', '--keep']);
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    if (flags.has(a)) args[a.slice(2)] = true;
    else args[a.slice(2)] = argv[++i];
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const configRef = args['config-ref'] ?? 'HEAD';
  const cases = loadCases(args.case);
  if (cases.length === 0) {
    console.error(args.case ? `no case "${args.case}"` : 'no cases');
    return 1;
  }
  if (args['dry-run']) return dryRun(cases, configRef);

  for (const { file, def } of cases) {
    const v = validateCase(def);
    if (!v.ok) {
      console.error(`invalid case ${file}:\n  ${v.errors.join('\n  ')}`);
      return 1;
    }
  }
  const mode = args.stub ? `stub ${args.stub}` : 'claude';
  const agent = args.stub
    ? stubAgent(args.stub)
    : claudeAgent({ maxBudgetUsd: Number(args['max-budget-usd'] ?? 3) });
  const outDir = path.resolve(args.out ?? path.join(evalDir, 'out'));
  fs.mkdirSync(path.join(outDir, 'cases'), { recursive: true });

  const records = [];
  for (const { def } of cases) {
    const r = await runCase(def, {
      agent,
      configRef,
      keep: Boolean(args.keep),
      outDir: path.join(outDir, 'cases'),
    });
    fs.writeFileSync(
      path.join(outDir, 'cases', `${def.id}.json`),
      `${JSON.stringify(r, null, 2)}\n`
    );
    console.error(
      `[${def.id}] ${r.verdict}${r.error ? `: ${r.error.split('\n')[0]}` : ''}`
    );
    records.push(r);
  }
  const ran = records.filter((r) => r.verdict !== 'skipped');
  const summary = summarizeRun(ran);
  const meta = {
    mode,
    config_ref: git(repoRoot, ['rev-parse', configRef]).trim(),
    generated_at: new Date().toISOString(),
  };
  fs.writeFileSync(
    path.join(outDir, 'latest.json'),
    `${JSON.stringify({ ...meta, summary, cases: records }, null, 2)}\n`
  );
  fs.writeFileSync(
    path.join(outDir, 'latest-metrics.json'),
    `${JSON.stringify({ ...meta, metrics: summary.metrics }, null, 2)}\n`
  );
  fs.writeFileSync(
    path.join(outDir, 'summary.md'),
    summaryMarkdown(summary, records, mode)
  );
  console.log(
    JSON.stringify(
      {
        summary,
        cases: records.map((r) => ({
          id: r.id,
          verdict: r.verdict,
          checks: r.checks.map((c) => ({
            id: c.id,
            passed: c.passed,
            detail: c.detail,
          })),
          error: r.error,
        })),
      },
      null,
      2
    )
  );

  if (summary.harness_errors > 0) return 1;
  if (args['min-pass-rate'] !== undefined) {
    const score = summary.metrics.case_pass_rate.score ?? 0;
    if (score < Number(args['min-pass-rate'])) {
      console.error(
        `case pass rate ${score} < --min-pass-rate ${args['min-pass-rate']}`
      );
      return 1;
    }
  }
  return 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error(e);
      process.exit(1);
    }
  );
}
