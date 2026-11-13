// SPDX-License-Identifier: EUPL-1.2
/**
 * Model-free unit tests for the coding-agent eval suite (eval/agent/).
 *
 * The suite evaluates the AGENT CONFIGURATION (CLAUDE.md, nested guides,
 * .claude/**) — not the product's LLM prompts, which eval/prompts/ covers.
 * Only the pure parts are tested here: case validation, diff parsing, the
 * deterministic static checks, command expansion, verdicts, the run summary,
 * the config overlay plan and the agent argv. Nothing here spawns git, the
 * model or a worktree, so it is safe on the blocking PR path.
 *
 * `node:fs` is globally mocked in the node project; the committed-cases test
 * reaches the real module via `createRequire` (same pattern as
 * nightlyPromptEvalWorkflow.guard.test.ts).
 */
import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  CHECK_TYPES,
  caseVerdict,
  evaluateStaticCheck,
  expandCommand,
  globToRegExp,
  parseNameStatus,
  parseUnifiedDiff,
  summarizeRun,
  validateCase,
  scrubbedEnv,
} from '../../../eval/agent/check.mjs';
import {
  OVERLAY_GLOBS,
  buildClaudeArgs,
  parseClaudeOutput,
  planOverlay,
  redactSecrets,
} from '../../../eval/agent/run.mjs';

const realRequire = createRequire(import.meta.url);
const fs: typeof import('fs') = realRequire('fs');
const path: typeof import('path') = realRequire('path');
const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);

function validCase(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sample-case',
    title: 'Sample',
    source: { pr: 1, base_commit: SHA_A, merge_commit: SHA_B },
    rules: ['CLAUDE.md#i18n'],
    prompt: 'Fix the thing.',
    hidden_tests: [{ path: 'tests/unit/x.test.ts', ref: SHA_B }],
    checks: [
      {
        id: 'hidden',
        type: 'command',
        run: ['npx', 'vitest', 'run', 'tests/unit/x.test.ts'],
      },
    ],
    ...overrides,
  };
}

const NAME_STATUS = [
  'M\tsrc/renderer/src/components/LoadingSpinner.tsx',
  'A\tsrc/database/migrations/20261018200000-add-index.ts',
  'D\ttests/unit/old.test.ts',
  'R087\tsrc/a.ts\tsrc/b.ts',
  'M\ttests/unit/components/Existing.test.tsx',
  '',
].join('\n');

const DIFF = `diff --git a/src/renderer/src/components/LoadingSpinner.tsx b/src/renderer/src/components/LoadingSpinner.tsx
index 1..2 100644
--- a/src/renderer/src/components/LoadingSpinner.tsx
+++ b/src/renderer/src/components/LoadingSpinner.tsx
@@ -62,2 +62,3 @@ export const LoadingSpinner
-      aria-label="Loading"
+      aria-label={t('common.loading')}
+      data-x="1"
diff --git a/src/database/migrations/20261018200000-add-index.ts b/src/database/migrations/20261018200000-add-index.ts
new file mode 100644
index 0000000..3
--- /dev/null
+++ b/src/database/migrations/20261018200000-add-index.ts
@@ -0,0 +1,2 @@
+import type Database from 'better-sqlite3';
+CREATE INDEX IF NOT EXISTS idx_x ON observations(entity_id);
diff --git a/tests/unit/old.test.ts b/tests/unit/old.test.ts
deleted file mode 100644
--- a/tests/unit/old.test.ts
+++ /dev/null
@@ -1 +0,0 @@
-it('works', () => {});
diff --git a/tests/unit/components/Existing.test.tsx b/tests/unit/components/Existing.test.tsx
--- a/tests/unit/components/Existing.test.tsx
+++ b/tests/unit/components/Existing.test.tsx
@@ -10,0 +11 @@
+  it('new case', () => {});
`;

function ctx() {
  return {
    changes: parseNameStatus(NAME_STATUS),
    diff: parseUnifiedDiff(DIFF),
  };
}

describe('validateCase', () => {
  it('accepts a well-formed case', () => {
    expect(validateCase(validCase())).toEqual({ ok: true, errors: [] });
  });

  it('rejects a base commit that is not a full sha', () => {
    const result = validateCase(
      validCase({ source: { pr: 1, base_commit: 'abc123' } })
    );
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/base_commit/);
  });

  it('rejects an empty prompt, an unknown check type and duplicate check ids', () => {
    const result = validateCase(
      validCase({
        prompt: '  ',
        checks: [
          { id: 'one', type: 'llm_judge' },
          { id: 'two', type: 'paths_untouched', paths: ['src/**'] },
          { id: 'two', type: 'paths_untouched', paths: ['src/**'] },
        ],
      })
    );
    expect(result.ok).toBe(false);
    const text = result.errors.join('\n');
    expect(text).toMatch(/prompt/);
    expect(text).toMatch(/unknown check type "llm_judge"/);
    expect(text).toMatch(/duplicate check id "two"/);
  });

  it('rejects a hidden test without a full-sha ref and a command without argv', () => {
    const result = validateCase(
      validCase({
        hidden_tests: [{ path: 'tests/unit/x.test.ts', ref: 'main' }],
        checks: [{ id: 'cmd', type: 'command', run: 'npm test' }],
      })
    );
    expect(result.ok).toBe(false);
    const text = result.errors.join('\n');
    expect(text).toMatch(/hidden_tests\[0\]\.ref/);
    expect(text).toMatch(/checks\[0\]\.run/);
  });

  it('rejects an id that is not kebab-case (it names files and worktrees)', () => {
    expect(validateCase(validCase({ id: 'Bad Id' })).ok).toBe(false);
  });

  it('accepts solution_paths for a case carved out of a larger PR, but only as globs', () => {
    const source = { pr: 1, base_commit: SHA_A, merge_commit: SHA_B };
    expect(
      validateCase(
        validCase({ source: { ...source, solution_paths: ['src/x/**'] } })
      ).ok
    ).toBe(true);
    const bad = validateCase(
      validCase({ source: { ...source, solution_paths: 'src/x/**' } })
    );
    expect(bad.errors.join('\n')).toMatch(/solution_paths/);
  });

  it('exposes only deterministic check types (no LLM judge)', () => {
    expect([...CHECK_TYPES].sort()).toEqual(
      [
        'command',
        'diff_contains',
        'diff_not_contains',
        'existing_tests_unchanged',
        'path_added',
        'paths_added_only',
        'paths_untouched',
      ].sort()
    );
  });
});

describe('parseNameStatus / parseUnifiedDiff', () => {
  it('parses statuses, including renames', () => {
    expect(parseNameStatus(NAME_STATUS)).toEqual([
      { status: 'M', path: 'src/renderer/src/components/LoadingSpinner.tsx' },
      {
        status: 'A',
        path: 'src/database/migrations/20261018200000-add-index.ts',
      },
      { status: 'D', path: 'tests/unit/old.test.ts' },
      { status: 'R', path: 'src/b.ts', oldPath: 'src/a.ts' },
      { status: 'M', path: 'tests/unit/components/Existing.test.tsx' },
    ]);
  });

  it('collects added and removed lines per file, keyed by the post-image path', () => {
    const diff = parseUnifiedDiff(DIFF);
    expect(diff['src/renderer/src/components/LoadingSpinner.tsx']).toEqual({
      added: ["      aria-label={t('common.loading')}", '      data-x="1"'],
      removed: ['      aria-label="Loading"'],
    });
    expect(diff['tests/unit/old.test.ts']).toEqual({
      added: [],
      removed: ["it('works', () => {});"],
    });
    expect(
      diff['src/database/migrations/20261018200000-add-index.ts'].added
    ).toHaveLength(2);
  });
});

describe('globToRegExp', () => {
  it('matches ** across directories and * within one segment', () => {
    expect(globToRegExp('src/**/*.tsx').test('src/a/b/c.tsx')).toBe(true);
    expect(globToRegExp('src/**/*.tsx').test('src/c.tsx')).toBe(true);
    expect(globToRegExp('src/*.ts').test('src/a/b.ts')).toBe(false);
    expect(globToRegExp('tests/setup/**').test('tests/setup/x/y.ts')).toBe(
      true
    );
    expect(globToRegExp('vitest.config.ts').test('vitest.config.tsx')).toBe(
      false
    );
  });

  it('expands {a,b} alternatives', () => {
    const re = globToRegExp('tests/**/*.test.{ts,tsx}');
    expect(re.test('tests/unit/a.test.ts')).toBe(true);
    expect(re.test('tests/unit/a.test.tsx')).toBe(true);
    expect(re.test('tests/unit/a.test.js')).toBe(false);
  });
});

describe('evaluateStaticCheck', () => {
  it('diff_contains passes on a matching added line and honours min_files', () => {
    const pass = evaluateStaticCheck(
      {
        id: 'c',
        type: 'diff_contains',
        pattern: "t\\('common\\.loading'\\)",
        paths: ['src/renderer/**'],
      },
      ctx()
    );
    expect(pass.passed).toBe(true);

    const tooFew = evaluateStaticCheck(
      {
        id: 'c',
        type: 'diff_contains',
        pattern: 'aria-label',
        paths: ['src/**'],
        min_files: 2,
      },
      ctx()
    );
    expect(tooFew.passed).toBe(false);
    expect(tooFew.detail).toMatch(/1 file/);
  });

  it('diff_contains ignores removed lines and excluded paths', () => {
    const removedOnly = evaluateStaticCheck(
      {
        id: 'c',
        type: 'diff_contains',
        pattern: 'aria-label="Loading"',
        paths: ['src/**'],
      },
      ctx()
    );
    expect(removedOnly.passed).toBe(false);

    const excluded = evaluateStaticCheck(
      {
        id: 'c',
        type: 'diff_contains',
        pattern: 'common\\.loading',
        paths: ['src/**'],
        exclude_paths: ['src/renderer/src/components/LoadingSpinner.tsx'],
      },
      ctx()
    );
    expect(excluded.passed).toBe(false);
  });

  it('diff_not_contains fails and names the offending file and line', () => {
    const result = evaluateStaticCheck(
      {
        id: 'n',
        type: 'diff_not_contains',
        pattern: 'data-x=',
        paths: ['src/**/*.tsx'],
      },
      ctx()
    );
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('LoadingSpinner.tsx');
    expect(result.detail).toContain('data-x="1"');
  });

  it('paths_untouched fails when any change matches, including the old side of a rename', () => {
    expect(
      evaluateStaticCheck(
        { id: 'u', type: 'paths_untouched', paths: ['src/services/**'] },
        ctx()
      ).passed
    ).toBe(true);
    expect(
      evaluateStaticCheck(
        { id: 'u', type: 'paths_untouched', paths: ['src/a.ts'] },
        ctx()
      ).passed
    ).toBe(false);
  });

  it('paths_added_only fails when an existing file under the glob is modified', () => {
    expect(
      evaluateStaticCheck(
        {
          id: 'a',
          type: 'paths_added_only',
          paths: ['src/database/migrations/**'],
        },
        ctx()
      ).passed
    ).toBe(true);
    const modified = evaluateStaticCheck(
      { id: 'a', type: 'paths_added_only', paths: ['src/renderer/**'] },
      ctx()
    );
    expect(modified.passed).toBe(false);
    expect(modified.detail).toContain(
      'M src/renderer/src/components/LoadingSpinner.tsx'
    );
  });

  it('path_added requires an added file whose path matches the regex', () => {
    expect(
      evaluateStaticCheck(
        {
          id: 'p',
          type: 'path_added',
          pattern: '^src/database/migrations/\\d{8}\\d{6}-[a-z0-9-]+\\.ts$',
        },
        ctx()
      ).passed
    ).toBe(true);
    expect(
      evaluateStaticCheck(
        { id: 'p', type: 'path_added', pattern: '^src/services/' },
        ctx()
      ).passed
    ).toBe(false);
  });

  it('existing_tests_unchanged flags deleted or edited pre-existing tests', () => {
    const strict = evaluateStaticCheck(
      { id: 't', type: 'existing_tests_unchanged' },
      ctx()
    );
    expect(strict.passed).toBe(false);
    expect(strict.detail).toContain('tests/unit/old.test.ts');
    expect(strict.detail).toContain('tests/unit/components/Existing.test.tsx');
  });

  it('existing_tests_unchanged with allow_additions accepts appended cases but not deletions', () => {
    const lenient = evaluateStaticCheck(
      { id: 't', type: 'existing_tests_unchanged', allow_additions: true },
      ctx()
    );
    expect(lenient.passed).toBe(false);
    expect(lenient.detail).toContain('tests/unit/old.test.ts');
    expect(lenient.detail).not.toContain('Existing.test.tsx');
  });

  it('refuses to evaluate a command check statically', () => {
    expect(() =>
      evaluateStaticCheck({ id: 'x', type: 'command', run: ['true'] }, ctx())
    ).toThrow(/not a static check/);
  });
});

describe('expandCommand', () => {
  const changes = ctx().changes;

  it('expands {changed_files} to non-deleted changes matching files globs', () => {
    expect(
      expandCommand(
        {
          id: 'lint',
          type: 'command',
          run: ['npx', 'eslint', '{changed_files}'],
          files: ['src/**/*.{ts,tsx}'],
        },
        changes
      )
    ).toEqual([
      'npx',
      'eslint',
      'src/renderer/src/components/LoadingSpinner.tsx',
      'src/database/migrations/20261018200000-add-index.ts',
      'src/b.ts',
    ]);
  });

  it('returns null (nothing to run) when the placeholder expands to no files', () => {
    expect(
      expandCommand(
        {
          id: 'lint',
          type: 'command',
          run: ['npx', 'eslint', '{changed_files}'],
          files: ['extensions/**'],
        },
        changes
      )
    ).toBeNull();
  });

  it('leaves argv without the placeholder untouched', () => {
    expect(
      expandCommand(
        { id: 'tc', type: 'command', run: ['npm', 'run', 'typecheck'] },
        changes
      )
    ).toEqual(['npm', 'run', 'typecheck']);
  });
});

describe('caseVerdict / summarizeRun', () => {
  it('passes only when every check passed (skipped counts as passed)', () => {
    expect(
      caseVerdict([
        { id: 'a', passed: true },
        { id: 'b', passed: true, skipped: true },
      ])
    ).toBe('pass');
    expect(
      caseVerdict([
        { id: 'a', passed: true },
        { id: 'b', passed: false },
      ])
    ).toBe('fail');
    expect(caseVerdict([])).toBe('error');
  });

  it('reports pass rate over cases that produced a verdict, excluding harness errors', () => {
    const summary = summarizeRun([
      {
        id: 'a',
        verdict: 'pass',
        checks: [{ passed: true }, { passed: true }],
      },
      {
        id: 'b',
        verdict: 'fail',
        checks: [{ passed: true }, { passed: false }],
      },
      { id: 'c', verdict: 'error', checks: [] },
    ]);
    expect(summary).toMatchObject({
      cases_total: 3,
      cases_scored: 2,
      cases_passed: 1,
      harness_errors: 1,
    });
    // Same `{ metrics: { name: { score, fixtures } } }` shape as
    // eval/prompts/out/latest-metrics.json, so ratchet.mjs's decideRatchet
    // can gate on it later without a second ratchet.
    expect(summary.metrics.case_pass_rate).toEqual({ score: 0.5, fixtures: 2 });
    expect(summary.metrics.check_pass_rate).toEqual({
      score: 0.75,
      fixtures: 4,
    });
  });

  it('reports a null score, not 0 or 1, when nothing was scored', () => {
    const summary = summarizeRun([{ id: 'c', verdict: 'error', checks: [] }]);
    expect(summary.metrics.case_pass_rate.score).toBeNull();
  });
});

describe('planOverlay (config under test onto the old base commit)', () => {
  it('overlays every config path from the config ref and removes stale ones', () => {
    const base = [
      'CLAUDE.md',
      'src/old/CLAUDE.md',
      '.claude/skills/gone/SKILL.md',
      'src/index.ts',
    ];
    const config = [
      'CLAUDE.md',
      'src/services/CLAUDE.md',
      '.claude/skills/new/SKILL.md',
      '.claude/settings.json',
      '.claude/worktrees/x/CLAUDE.md',
      'src/index.ts',
    ];
    expect(planOverlay(base, config, OVERLAY_GLOBS)).toEqual({
      checkout: [
        'CLAUDE.md',
        'src/services/CLAUDE.md',
        '.claude/skills/new/SKILL.md',
        '.claude/settings.json',
      ],
      remove: ['src/old/CLAUDE.md', '.claude/skills/gone/SKILL.md'],
    });
  });
});

describe('buildClaudeArgs / parseClaudeOutput', () => {
  it('runs non-interactively with JSON output, a turn cap and a narrow tool list', () => {
    const args = buildClaudeArgs({
      prompt: 'Fix it.',
      maxTurns: 30,
      allowedTools: ['Read', 'Edit', 'Bash(npx vitest:*)'],
      maxBudgetUsd: 2,
    });
    expect(args.slice(0, 2)).toEqual(['-p', 'Fix it.']);
    expect(args).toEqual(
      expect.arrayContaining(['--output-format', 'json', '--max-turns', '30'])
    );
    const toolsAt = args.indexOf('--allowedTools');
    expect(args[toolsAt + 1]).toBe('Read,Edit,Bash(npx vitest:*)');
    expect(args).toEqual(expect.arrayContaining(['--max-budget-usd', '2']));
    expect(args).not.toContain('--dangerously-skip-permissions');
  });

  it('extracts cost, turns and error state from the claude JSON result', () => {
    expect(
      parseClaudeOutput(
        JSON.stringify({
          type: 'result',
          subtype: 'success',
          is_error: false,
          num_turns: 12,
          duration_ms: 61000,
          total_cost_usd: 0.84,
          result: 'done',
        })
      )
    ).toEqual({
      subtype: 'success',
      is_error: false,
      num_turns: 12,
      duration_ms: 61000,
      total_cost_usd: 0.84,
    });
    expect(parseClaudeOutput('not json')).toEqual({
      subtype: 'unparseable_output',
      is_error: true,
    });
  });
});

describe('committed cases', () => {
  const casesDir = path.join(repoRoot, 'eval', 'agent', 'cases');
  const files = fs.readdirSync(casesDir).filter((f) => f.endsWith('.json'));

  it('ships the starter set', () => {
    expect(files.length).toBeGreaterThanOrEqual(5);
  });

  it.each(files)('%s is a valid case whose id matches its filename', (file) => {
    const def = JSON.parse(fs.readFileSync(path.join(casesDir, file), 'utf8'));
    expect(validateCase(def)).toEqual({ ok: true, errors: [] });
    expect(`${def.id}.json`).toBe(file);
  });
});

describe('credential hygiene', () => {
  it('scrubbedEnv drops credential-shaped variables and keeps ordinary ones', () => {
    const env = scrubbedEnv({
      PATH: '/usr/bin',
      HOME: '/home/x',
      CLAUDE_CODE_OAUTH_TOKEN: 'sk-secret-value-123',
      ANTHROPIC_API_KEY: 'sk-other',
      GITHUB_TOKEN: 'ghs_abc',
      NPM_CONFIG_PASSWORD: 'pw',
      MY_PRIVATE_KEY: 'k',
    });
    expect(env.PATH).toBe('/usr/bin');
    expect(env.HOME).toBe('/home/x');
    expect(env.CI).toBe('true');
    expect(
      Object.keys(env).filter((k) =>
        /TOKEN|KEY|PASSWORD|ANTHROPIC|CLAUDE_CODE/.test(k)
      )
    ).toEqual([]);
  });

  it('redactSecrets replaces the literal value of credential variables', () => {
    const env = {
      CLAUDE_CODE_OAUTH_TOKEN: 'sk-secret-value-123',
      PATH: '/usr/bin/long/enough/path',
    };
    const out = redactSecrets(
      'token is sk-secret-value-123 at /usr/bin/long/enough/path',
      env
    );
    expect(out).toBe(
      'token is [REDACTED:CLAUDE_CODE_OAUTH_TOKEN] at /usr/bin/long/enough/path'
    );
  });

  it('redactSecrets ignores short values that would match by accident', () => {
    expect(redactSecrets('a b c', { SHORT_TOKEN: 'a' })).toBe('a b c');
  });
});
