// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.6 — the MCP golden prompt set (`eval/mcp/golden-prompts.json`):
 * every entry has the expected shape, and every tool it names is one the
 * ledger serves to assistants (not merely a catalog entry).
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { servedEntries } from '../../../src/mcp/catalog/served';

interface GoldenPrompt {
  id: string;
  source: string;
  prompt: string;
  tool_sequence: string[];
  done_signal: string;
}

const FILE = path.resolve(__dirname, '../../../eval/mcp/golden-prompts.json');
const set = JSON.parse(fs.readFileSync(FILE, 'utf8')) as {
  version: number;
  prompts: GoldenPrompt[];
};
const SERVED = new Set(servedEntries('full').map((entry) => entry.name));
const nonEmpty = (value: unknown) =>
  typeof value === 'string' && value.trim().length > 0;

describe('MCP golden prompts', () => {
  it('is a versioned, non-empty set with unique ids', () => {
    expect(set.version).toBe(1);
    expect(set.prompts.length).toBeGreaterThan(0);
    const ids = set.prompts.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(set.prompts.map((p) => [p.id, p] as const))(
    '%s has a prompt, a tool sequence and a done signal',
    (_id, entry) => {
      expect(Object.keys(entry).sort()).toEqual(
        ['done_signal', 'id', 'prompt', 'source', 'tool_sequence'].sort()
      );
      for (const key of ['id', 'source', 'prompt', 'done_signal'] as const) {
        expect(nonEmpty(entry[key]), key).toBe(true);
      }
      expect(entry.tool_sequence.length).toBeGreaterThan(0);
    }
  );

  it.each(set.prompts.map((p) => [p.id, p.tool_sequence] as const))(
    '%s names only tools served to assistants',
    (_id, tools) => {
      for (const tool of tools) expect(SERVED.has(tool), tool).toBe(true);
    }
  );

  it('holds the intro-path prompt: find-path, then get-contact', () => {
    const intro = set.prompts.find((p) => p.id === 'intro-path');
    expect(intro).toEqual({
      id: 'intro-path',
      source: 'PRD (Epic 95)',
      prompt: 'How can I get introduced to X / someone at Y?',
      tool_sequence: ['find-path', 'get-contact'],
      done_signal: 'a path with the person to ask first',
    });
  });
});
