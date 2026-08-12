// SPDX-License-Identifier: EUPL-1.2
/**
 * Config guard for the nightly prompt-eval workflow (Story 51.7, AC4). Two
 * invariants the model-in-the-loop eval MUST hold, checked as a mirror-drift
 * test against the actual `.github/workflows/*.yml`:
 *
 *   1. `nightly-prompt-eval.yml` triggers on EXACTLY {schedule, workflow_dispatch}
 *      — never on `pull_request`/`push` (a ~3-minute model run must not enter
 *      the blocking PR path).
 *   2. No PR-triggered workflow anywhere in `.github/workflows/` invokes the
 *      slow eval steps (`eval:prompts` / `eval:ratchet` / the `eval/prompts`
 *      scripts) — so the eval can never sneak back onto the PR path via another
 *      workflow.
 *
 * `node:fs`/`path` are globally mocked in the node test project; this reaches
 * the REAL modules via `createRequire` (same pattern as the ratchet CLI test).
 * The YAML is parsed with a small indentation-aware extractor rather than a
 * YAML library (none is a dependency) — sufficient for the flat `on:` blocks
 * these workflows use.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const realRequire = createRequire(import.meta.url);
const fs: typeof import('fs') = realRequire('fs');
const path: typeof import('path') = realRequire('path');

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const workflowsDir = path.join(repoRoot, '.github', 'workflows');

/** Read every workflow file's raw text. */
function readWorkflows(): Array<{ name: string; text: string }> {
  return fs
    .readdirSync(workflowsDir)
    .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
    .map((f) => ({
      name: f,
      text: fs.readFileSync(path.join(workflowsDir, f), 'utf8'),
    }));
}

/**
 * Extract the top-level trigger keys under an `on:` block. Handles the two
 * shapes these workflows use: a mapping block (`on:` then 2-space-indented
 * `schedule:`/`workflow_dispatch:`/`pull_request:` keys) and an inline
 * sequence/map on the same line (`on: [push]` / `on: push`).
 */
function extractTriggers(text: string): Set<string> {
  const lines = text.split('\n');
  const triggers = new Set<string>();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const onMatch = /^on:(.*)$/.exec(line);
    if (!onMatch) continue;

    const inline = onMatch[1].trim();
    if (inline) {
      // `on: push` or `on: [push, pull_request]`
      const cleaned = inline.replace(/[[\]]/g, '');
      for (const tok of cleaned.split(',')) {
        const t = tok.trim();
        if (t) triggers.add(t);
      }
      return triggers;
    }

    // Mapping block: collect 2-space-indented keys until dedent to column 0.
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j];
      if (l.trim() === '' || l.trimStart().startsWith('#')) continue;
      const indent = l.length - l.trimStart().length;
      if (indent === 0) break; // next top-level key ends the block
      const keyMatch = /^ {2}([A-Za-z_]+):/.exec(l);
      if (keyMatch) triggers.add(keyMatch[1]);
    }
    return triggers;
  }
  return triggers;
}

const PR_TRIGGERS = ['pull_request', 'pull_request_target', 'push'];
const EVAL_STEP_MARKERS = ['eval:prompts', 'eval:ratchet', 'eval/prompts'];

describe('nightly prompt-eval workflow guard (Story 51.7 AC4)', () => {
  it('nightly-prompt-eval.yml triggers on EXACTLY schedule + workflow_dispatch', () => {
    const file = path.join(workflowsDir, 'nightly-prompt-eval.yml');
    expect(fs.existsSync(file)).toBe(true);
    const triggers = extractTriggers(fs.readFileSync(file, 'utf8'));
    expect([...triggers].sort()).toEqual(['schedule', 'workflow_dispatch']);
    // Belt-and-suspenders: no PR trigger present.
    for (const pr of PR_TRIGGERS) {
      expect(triggers.has(pr)).toBe(false);
    }
  });

  it('no PR-triggered workflow invokes the slow eval steps', () => {
    const workflows = readWorkflows();
    // Guard the guard: there must actually BE some PR-triggered workflows, or
    // this test would pass vacuously.
    const prTriggered = workflows.filter((w) => {
      const triggers = extractTriggers(w.text);
      return PR_TRIGGERS.some((t) => triggers.has(t));
    });
    expect(prTriggered.length).toBeGreaterThan(0);

    for (const wf of prTriggered) {
      for (const marker of EVAL_STEP_MARKERS) {
        expect(
          wf.text.includes(marker),
          `PR-triggered workflow ${wf.name} must not run "${marker}"`
        ).toBe(false);
      }
    }
  });

  it('the ONLY workflow referencing the eval scripts is the nightly one', () => {
    const referencing = readWorkflows().filter((w) =>
      EVAL_STEP_MARKERS.some((m) => w.text.includes(m))
    );
    expect(referencing.map((w) => w.name)).toEqual(['nightly-prompt-eval.yml']);
  });
});
