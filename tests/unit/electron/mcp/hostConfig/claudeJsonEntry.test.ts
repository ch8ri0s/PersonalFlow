// SPDX-License-Identifier: EUPL-1.2
/**
 * Claude Desktop JSON placement (Story 92.3): only `mcpServers.personalflow`
 * changes, in the file's own indent and line ending.
 */
import { describe, it, expect } from 'vitest';
import {
  hasClaudeJsonEntry,
  planClaudeJsonEntry,
} from '../../../../../src/electron/mcp/hostConfig/claudeJsonEntry';
import type { HostConfigEntry } from '../../../../../src/electron/mcp/assistantHostTable';

const ENTRY: HostConfigEntry = {
  command: '/Applications/PersonalFLOW.app/Contents/MacOS/PersonalFLOW',
  args: [
    '/Applications/PersonalFLOW.app/Contents/Resources/app.asar.unpacked/dist-mcp/mcp/server.js',
    '--descriptor',
    '/Users/u/Library/Application Support/PersonalFLOW/agent-ledger.json',
    '--host',
    'claude-desktop',
    '--profile',
    'full',
  ],
  env: { ELECTRON_RUN_AS_NODE: '1' },
};

function editText(text: string | null): string {
  const plan = planClaudeJsonEntry(text, 'personalflow', ENTRY);
  if (plan.kind !== 'edit') throw new Error(`expected edit, got ${plan.kind}`);
  return plan.text;
}

describe('planClaudeJsonEntry', () => {
  it('creates a file holding only the entry when there is none', () => {
    const text = editText(null);
    expect(JSON.parse(text)).toEqual({ mcpServers: { personalflow: ENTRY } });
    expect(text.endsWith('}\n')).toBe(true);
    expect(planClaudeJsonEntry('  \n', 'personalflow', ENTRY).kind).toBe(
      'edit'
    );
  });

  it('adds the entry and keeps every other byte (odd 4-space indent, other keys)', () => {
    const original = [
      '{',
      '    "globalShortcut": "Ctrl+Space",',
      '    "mcpServers": {',
      '        "filesystem": {"command": "npx",   "args": ["-y", "@mcp/fs"]}',
      '    },',
      '    "zeta": [1,2,   3]',
      '}',
    ].join('\n');
    const text = editText(original);
    expect(
      text.startsWith(
        '{\n    "globalShortcut": "Ctrl+Space",\n    "mcpServers": {\n        "filesystem": {"command": "npx",   "args": ["-y", "@mcp/fs"]}'
      )
    ).toBe(true);
    expect(text.endsWith('    },\n    "zeta": [1,2,   3]\n}')).toBe(true);
    expect(text).toContain(
      '\n        "personalflow": {\n            "command"'
    );
    const parsed = JSON.parse(text);
    expect(parsed.mcpServers.personalflow).toEqual(ENTRY);
    expect(parsed.mcpServers.filesystem).toEqual({
      command: 'npx',
      args: ['-y', '@mcp/fs'],
    });
  });

  it('keeps CRLF line endings and tab indent', () => {
    const original = '{\r\n\t"mcpServers": {}\r\n}\r\n';
    const text = editText(original);
    expect(text).not.toMatch(/[^\r]\n/);
    expect(text).toContain('\r\n\t\t"personalflow"');
    expect(text.endsWith('}\r\n')).toBe(true);
  });

  it('creates mcpServers when the file has none', () => {
    const text = editText('{\n  "theme": "dark"\n}\n');
    expect(JSON.parse(text)).toEqual({
      theme: 'dark',
      mcpServers: { personalflow: ENTRY },
    });
    expect(text.startsWith('{\n  "theme": "dark",')).toBe(true);
  });

  it('replaces a stale entry and leaves its neighbours alone', () => {
    const original = JSON.stringify(
      {
        mcpServers: {
          a: { command: 'a' },
          personalflow: { command: 'node', args: ['old'] },
          z: { command: 'z' },
        },
      },
      null,
      2
    );
    const text = editText(original);
    const parsed = JSON.parse(text);
    expect(parsed.mcpServers.personalflow).toEqual(ENTRY);
    expect(Object.keys(parsed.mcpServers)).toEqual(['a', 'personalflow', 'z']);
    expect(
      text.startsWith(
        '{\n  "mcpServers": {\n    "a": {\n      "command": "a"\n    },'
      )
    ).toBe(true);
  });

  it('is unchanged on a second run', () => {
    const once = editText('{"mcpServers": {"x": {"command": "x"}}}');
    expect(planClaudeJsonEntry(once, 'personalflow', ENTRY)).toEqual({
      kind: 'unchanged',
    });
  });

  it('reports another key that launches the proxy (.mcpb / plugin)', () => {
    const original = JSON.stringify({
      mcpServers: {
        'personalflow-x': {
          command: 'x',
          args: ['C:\\PF\\dist-mcp\\mcp\\server.js'],
        },
      },
    });
    expect(planClaudeJsonEntry(original, 'personalflow', ENTRY)).toEqual({
      kind: 'already_present',
      existing_key: 'personalflow-x',
    });
  });

  it('does not count its own key as a duplicate', () => {
    const original = JSON.stringify({
      mcpServers: {
        personalflow: {
          command: 'node',
          args: ['/repo/dist-mcp/mcp/server.js'],
        },
      },
    });
    expect(planClaudeJsonEntry(original, 'personalflow', ENTRY).kind).toBe(
      'edit'
    );
  });

  it('refuses malformed JSON, comments and non-object roots', () => {
    expect(
      planClaudeJsonEntry('{"mcpServers": {', 'personalflow', ENTRY).kind
    ).toBe('malformed');
    expect(planClaudeJsonEntry('{ // c\n}', 'personalflow', ENTRY).kind).toBe(
      'malformed'
    );
    expect(planClaudeJsonEntry('[1]', 'personalflow', ENTRY).kind).toBe(
      'malformed'
    );
  });

  it('refuses an mcpServers that is not an object', () => {
    expect(
      planClaudeJsonEntry('{"mcpServers": []}', 'personalflow', ENTRY).kind
    ).toBe('unsupported_layout');
  });
});

describe('hasClaudeJsonEntry', () => {
  it('is true only for the current entry', () => {
    expect(hasClaudeJsonEntry(editText(null), 'personalflow', ENTRY)).toBe(
      true
    );
    expect(
      hasClaudeJsonEntry('{"mcpServers": {}}', 'personalflow', ENTRY)
    ).toBe(false);
    expect(hasClaudeJsonEntry('nope', 'personalflow', ENTRY)).toBe(false);
  });
});
