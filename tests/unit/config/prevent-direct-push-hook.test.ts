// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for the Claude Code PreToolUse hook .claude/hooks/prevent-direct-push.py.
 *
 * Each case spawns the real script with hook JSON on stdin and reads the
 * decision it prints: nothing (allow), "deny" or "ask". Directory cases run
 * against throwaway repos built in a temp dir — one checkout on `dev`, one on
 * `feature/x`, and a linked worktree of the dev checkout on `feature/wt` — so
 * nothing depends on the state of the real checkout. No case ever pushes: the
 * hook only parses the command line and asks git for the current branch.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const HOOK = path.resolve(
  __dirname,
  '../../../.claude/hooks/prevent-direct-push.py'
);

const pythonProbe = spawnSync('python3', ['--version'], { encoding: 'utf8' });
const hasPython = !pythonProbe.error && pythonProbe.status === 0;
const suiteName = hasPython
  ? 'prevent-direct-push hook'
  : 'prevent-direct-push hook (SKIPPED: python3 is not on PATH)';
if (!hasPython) {
  console.warn('[prevent-direct-push hook] skipping: python3 is not on PATH');
}

type Decision = 'allow' | 'deny' | 'ask';

let root = '';
let devRepo = '';
let featRepo = '';
let worktree = '';
let env: NodeJS.ProcessEnv = {};

function git(cwd: string, ...args: string[]): void {
  execFileSync('git', args, { cwd, env, stdio: 'ignore' });
}

function runRaw(stdin: string) {
  return spawnSync('python3', [HOOK], {
    input: stdin,
    encoding: 'utf8',
    env,
    timeout: 15_000,
  });
}

function run(
  command: string,
  cwd: string
): { decision: Decision; reason: string } {
  const res = runRaw(
    JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd })
  );
  expect(res.status, res.stderr).toBe(0);
  const out = res.stdout.trim();
  if (!out) return { decision: 'allow', reason: '' };
  const parsed = JSON.parse(out).hookSpecificOutput;
  return {
    decision: parsed.permissionDecision,
    reason: parsed.permissionDecisionReason,
  };
}

function decide(command: string, cwd: string): Decision {
  return run(command, cwd).decision;
}

describe.skipIf(!hasPython)(suiteName, () => {
  beforeAll(() => {
    root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'push-guard-'))
    );
    const globalConfig = path.join(root, 'gitconfig');
    fs.writeFileSync(globalConfig, '');
    env = {
      PATH: process.env.PATH,
      HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: globalConfig,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.invalid',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.invalid',
    };
    devRepo = path.join(root, 'dev');
    featRepo = path.join(root, 'feat');
    worktree = path.join(root, 'wt');
    for (const [dir, branch] of [
      [devRepo, 'dev'],
      [featRepo, 'feature/x'],
    ]) {
      fs.mkdirSync(dir);
      git(dir, 'init', '-q', '-b', branch);
      git(dir, 'commit', '-q', '--allow-empty', '-m', 'init');
    }
    fs.mkdirSync(path.join(featRepo, 'sub'));
    git(devRepo, 'worktree', 'add', '-q', '-b', 'feature/wt', worktree);
    // A repo-local alias that expands to a push, visible only from the dev checkout.
    git(devRepo, 'config', 'alias.ship', 'push');
  });

  afterAll(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true });
  });

  describe('bare push follows cd', () => {
    it('allows cd <feature checkout> && push when the session is on dev (reported false positive)', () => {
      expect(decide(`cd ${featRepo} && git status && git push`, devRepo)).toBe(
        'allow'
      );
    });

    it('denies cd <dev checkout> && push when the session is on a feature branch (false negative)', () => {
      expect(decide(`cd ${devRepo} && git push`, featRepo)).toBe('deny');
    });

    it('resolves a relative cd against the session directory', () => {
      expect(decide('cd ../feat && git push', devRepo)).toBe('allow');
      expect(decide('cd ../dev && git push', featRepo)).toBe('deny');
    });

    it('applies two cds in sequence', () => {
      expect(decide('cd .. && cd feat && git push', devRepo)).toBe('allow');
      expect(decide('cd ../feat && cd ../dev && git push', featRepo)).toBe(
        'deny'
      );
    });

    it('follows cd into a subdirectory of a checkout', () => {
      expect(decide('cd ../feat/sub && git push', devRepo)).toBe('allow');
    });

    it('handles quoted paths and ~', () => {
      expect(decide(`cd "${featRepo}" && git push`, devRepo)).toBe('allow');
      expect(decide("cd '../dev' && git push", featRepo)).toBe('deny');
      expect(decide('cd ~/feat && git push', devRepo)).toBe('allow');
      expect(decide('cd ~/dev && git push', featRepo)).toBe('deny');
    });

    it('follows a linked worktree on a feature branch', () => {
      expect(decide('cd ../wt && git push', devRepo)).toBe('allow');
      expect(decide('cd ../dev && git push', worktree)).toBe('deny');
    });

    it('treats a newline like a separator for cd', () => {
      expect(decide('cd ../feat\ngit push', devRepo)).toBe('allow');
    });

    it('follows pushd and popd', () => {
      expect(decide('pushd ../feat && git push', devRepo)).toBe('allow');
      expect(decide('pushd ../feat && popd && git push', devRepo)).toBe('deny');
    });

    it('resolves HEAD and @ refspecs in the cd directory', () => {
      expect(decide('cd ../feat && git push origin HEAD', devRepo)).toBe(
        'allow'
      );
      expect(decide('cd ../dev && git push origin HEAD', featRepo)).toBe(
        'deny'
      );
      expect(decide('cd ../dev && git push -u origin @', featRepo)).toBe(
        'deny'
      );
    });

    it('resolves a repo-local alias in the cd directory', () => {
      expect(decide('cd ../dev && git ship', featRepo)).toBe('deny');
    });
  });

  describe('cd scope', () => {
    it('keeps a cd inside a subshell from leaking out', () => {
      expect(decide('(cd ../feat && git push)', devRepo)).toBe('allow');
      expect(decide('(cd ../feat) && git push', devRepo)).toBe('deny');
      expect(decide('(cd ../dev)&&git push', featRepo)).toBe('allow');
    });

    it('keeps a cd in a pipeline or background job from leaking out', () => {
      expect(decide('cd ../feat | cat; git push', devRepo)).toBe('deny');
      expect(decide('cd ../dev | cat; git push', featRepo)).toBe('allow');
      expect(decide('cd ../feat & git push', devRepo)).toBe('deny');
    });

    it('starts sh -c from the directory in effect and does not leak its cd', () => {
      expect(decide(`cd ${devRepo} && sh -c 'git push'`, featRepo)).toBe(
        'deny'
      );
      expect(decide(`sh -c 'cd ${devRepo} && git push'`, featRepo)).toBe(
        'deny'
      );
      expect(decide(`sh -c 'cd ${devRepo}'; git push`, featRepo)).toBe('allow');
    });

    it('starts eval from the directory in effect', () => {
      expect(decide(`cd ${devRepo} && eval "git push"`, featRepo)).toBe('deny');
      expect(decide(`cd ${featRepo} && eval "git push"`, devRepo)).toBe(
        'allow'
      );
    });
  });

  describe('git -C, --git-dir and --work-tree', () => {
    it('honours git -C <dir>', () => {
      expect(decide(`git -C ${devRepo} push`, featRepo)).toBe('deny');
      expect(decide(`git -C ${featRepo} push`, devRepo)).toBe('allow');
      expect(decide('git -C ../dev push', featRepo)).toBe('deny');
    });

    it('chains repeated -C relative to the previous one', () => {
      expect(decide(`git -C ${root} -C dev push`, featRepo)).toBe('deny');
      expect(decide(`git -C ${root} -C feat push`, devRepo)).toBe('allow');
    });

    it('combines cd and -C', () => {
      expect(decide(`cd ${root} && git -C dev push`, featRepo)).toBe('deny');
    });

    it('honours --git-dir', () => {
      expect(decide(`git --git-dir=${devRepo}/.git push`, featRepo)).toBe(
        'deny'
      );
      expect(
        decide(
          `git --git-dir ${featRepo}/.git --work-tree ${featRepo} push`,
          devRepo
        )
      ).toBe('allow');
    });

    it('takes the branch from the repository, not from --work-tree', () => {
      expect(decide(`git --work-tree=${devRepo} push`, featRepo)).toBe('allow');
    });
  });

  describe('unresolvable directory', () => {
    const missing = '/nonexistent/push-guard-test-dir';

    it('asks for a bare push after cd to a path that does not exist', () => {
      const res = run(`cd ${missing} && git push`, devRepo);
      expect(res.decision).toBe('ask');
      expect(res.reason).toMatch(/which branch/);
    });

    it('asks for a bare push after cd "$DIR", cd -, or command substitution', () => {
      expect(decide('cd "$DIR" && git push', featRepo)).toBe('ask');
      expect(decide('cd - && git push', featRepo)).toBe('ask');
      expect(
        decide('cd $(git rev-parse --show-toplevel) && git push', featRepo)
      ).toBe('ask');
      expect(decide('cd `pwd` && git push', featRepo)).toBe('ask');
    });

    it('asks for a bare push in a directory that is not a git checkout', () => {
      expect(decide(`cd ${root} && git push`, featRepo)).toBe('ask');
      expect(decide(`git -C ${root} push`, featRepo)).toBe('ask');
    });

    it('asks for git -C with an unresolvable directory', () => {
      expect(decide('git -C "$DIR" push', featRepo)).toBe('ask');
      expect(decide(`git -C ${missing} push origin HEAD`, featRepo)).toBe(
        'ask'
      );
    });

    it('keeps explicit refspecs independent of the directory', () => {
      expect(
        decide(`cd ${missing} && git push origin feature/x`, devRepo)
      ).toBe('allow');
      expect(decide(`cd ${missing} && git push origin dev`, featRepo)).toBe(
        'deny'
      );
      expect(decide('cd "$DIR" && git push origin main', featRepo)).toBe(
        'deny'
      );
    });

    it('recovers once a later cd names an absolute checkout', () => {
      expect(decide(`cd "$DIR" && cd ${featRepo} && git push`, devRepo)).toBe(
        'allow'
      );
    });
  });

  describe('existing behaviour (regression table)', () => {
    const table: Array<[string, Decision, 'dev' | 'feat']> = [
      ['git push origin dev', 'deny', 'feat'],
      ['git push origin main', 'deny', 'feat'],
      ['git push origin feature/x', 'allow', 'dev'],
      ['git push origin dev-tools', 'allow', 'dev'],
      ['git push origin HEAD:dev', 'deny', 'feat'],
      ['git push origin +dev', 'deny', 'feat'],
      ['git push origin refs/heads/main', 'deny', 'feat'],
      ['git push origin --delete dev', 'deny', 'feat'],
      ['git push --force origin main', 'deny', 'feat'],
      ['git push', 'deny', 'dev'],
      ['git push', 'allow', 'feat'],
      ['git push -u origin HEAD', 'deny', 'dev'],
      ['git push origin HEAD', 'allow', 'feat'],
      ['git push --all origin', 'deny', 'feat'],
      ['git status\ngit push origin dev', 'deny', 'feat'],
      ['env FOO=1 git push origin dev', 'deny', 'feat'],
      ['timeout 30 git push origin dev', 'deny', 'feat'],
      ['sudo -u x git push origin dev', 'deny', 'feat'],
      ["sh -c 'git push origin dev'", 'deny', 'feat'],
      ['bash -lc "git push origin main"', 'deny', 'feat'],
      ['eval "git push origin dev"', 'deny', 'feat'],
      ['git ship origin dev', 'deny', 'dev'],
      ['git ship origin feature/y', 'allow', 'dev'],
      ['git -c alias.p=push p origin dev', 'ask', 'feat'],
      ['GIT_DIR=/tmp/x git push origin feature/y', 'ask', 'feat'],
      ['git commit -m "push fix to dev"', 'allow', 'dev'],
      ['git status', 'allow', 'dev'],
      ['ls -la', 'allow', 'dev'],
    ];

    it.each(table)('%j -> %s (session on %s)', (command, expected, session) => {
      expect(decide(command, session === 'dev' ? devRepo : featRepo)).toBe(
        expected
      );
    });

    it('ignores tools other than Bash', () => {
      const res = runRaw(
        JSON.stringify({
          tool_name: 'Read',
          tool_input: { command: 'git push origin dev' },
        })
      );
      expect(res.stdout.trim()).toBe('');
    });

    it.each([
      ['garbage', 'not json at all {'],
      ['empty', ''],
      ['non-object JSON', '[1, 2]'],
    ])('exits without a deny on %s stdin', (_label, stdin) => {
      const res = runRaw(stdin);
      expect(res.stdout).not.toContain('deny');
      expect(res.status).not.toBe(2);
    });
  });
});
