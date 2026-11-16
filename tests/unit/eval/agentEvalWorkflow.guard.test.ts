// SPDX-License-Identifier: EUPL-1.2
/**
 * Config guard for .github/workflows/agent-evals.yml (eval/agent/README.md).
 * The coding-agent eval calls a paid model and runs an agent that can write
 * to node_modules, so until it is promoted to a gate it must hold:
 *
 *   1. triggers on EXACTLY {schedule, workflow_dispatch} — never the PR path;
 *   2. `permissions: contents: read` only;
 *   3. node_modules cache is restore-only (no `actions/cache@` / `cache/save`,
 *      no setup-node `cache:` input, which saves in a post step);
 *   4. every third-party action is pinned to a full commit SHA.
 *
 * Text-level checks (no YAML dependency), like
 * nightlyPromptEvalWorkflow.guard.test.ts. `node:fs` is globally mocked in
 * the node project; the real module is reached via `createRequire`.
 */
import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const realRequire = createRequire(import.meta.url);
const fs: typeof import('fs') = realRequire('fs');
const path: typeof import('path') = realRequire('path');

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const text = fs.readFileSync(
  path.join(repoRoot, '.github', 'workflows', 'agent-evals.yml'),
  'utf8'
);

/** Top-level keys under the `on:` block. */
function triggers(yaml: string): string[] {
  const lines = yaml.split('\n');
  const start = lines.findIndex((l) => /^on:\s*$/.test(l));
  const keys: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break;
    const m = line.match(/^ {2}([a-z_]+):/);
    if (m) keys.push(m[1]);
  }
  return keys;
}

describe('agent-evals.yml guard', () => {
  it('triggers only on schedule and workflow_dispatch', () => {
    expect(triggers(text).sort()).toEqual(['schedule', 'workflow_dispatch']);
  });

  it('grants contents: read and nothing else', () => {
    const block = text.match(/^permissions:\n((?: {2}.*\n)+)/m);
    expect(block?.[1].trim()).toBe('contents: read');
  });

  it('restores the node_modules cache without ever saving one', () => {
    expect(text).toMatch(/actions\/cache\/restore@/);
    expect(text).not.toMatch(/actions\/cache@/);
    expect(text).not.toMatch(/actions\/cache\/save@/);
    expect(text).not.toMatch(/^\s+cache:\s*npm/m);
  });

  it('pins every action to a full commit sha', () => {
    const uses = [...text.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
    expect(uses.length).toBeGreaterThan(0);
    for (const ref of uses) {
      expect(ref).toMatch(/@[0-9a-f]{40}$/);
    }
  });
});
