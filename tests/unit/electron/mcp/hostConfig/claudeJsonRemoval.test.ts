// SPDX-License-Identifier: EUPL-1.2
/**
 * Claude Desktop JSON removal (Story 92.8): only `mcpServers.personalflow`
 * launching the proxy is deleted, with its separating comma; every other
 * byte stays.
 */
import { describe, it, expect } from 'vitest';
import {
  hasClaudeJsonProxyEntry,
  planClaudeJsonEntry,
  planClaudeJsonRemoval,
} from '../../../../../src/electron/mcp/hostConfig/claudeJsonEntry';
import type { HostConfigEntry } from '../../../../../src/electron/mcp/assistantHostTable';

const ENTRY: HostConfigEntry = {
  command: '/Applications/PersonalFLOW.app/Contents/MacOS/PersonalFLOW',
  args: ['/x/dist-mcp/mcp/server.js', '--host', 'claude-desktop'],
  env: { ELECTRON_RUN_AS_NODE: '1' },
};
const OURS = JSON.stringify(ENTRY);

function removed(text: string | null): string {
  const plan = planClaudeJsonRemoval(text, 'personalflow');
  if (plan.kind !== 'edit') throw new Error(`expected edit, got ${plan.kind}`);
  return plan.text;
}

function placed(text: string | null): string {
  const plan = planClaudeJsonEntry(text, 'personalflow', ENTRY);
  if (plan.kind !== 'edit') throw new Error(`expected edit, got ${plan.kind}`);
  return plan.text;
}

describe('planClaudeJsonRemoval', () => {
  it('a missing, empty or whitespace file is absent', () => {
    expect(planClaudeJsonRemoval(null, 'personalflow')).toEqual({
      kind: 'absent',
    });
    expect(planClaudeJsonRemoval('', 'personalflow').kind).toBe('absent');
    expect(planClaudeJsonRemoval(' \n', 'personalflow').kind).toBe('absent');
  });

  it('a file without the key (or without mcpServers) is absent', () => {
    expect(planClaudeJsonRemoval('{"a":1}', 'personalflow').kind).toBe(
      'absent'
    );
    expect(
      planClaudeJsonRemoval(
        '{"mcpServers":{"other":{"command":"x","args":[]}}}',
        'personalflow'
      ).kind
    ).toBe('absent');
  });

  it('malformed JSON is malformed', () => {
    expect(planClaudeJsonRemoval('{"a":', 'personalflow').kind).toBe(
      'malformed'
    );
    expect(planClaudeJsonRemoval('[1]', 'personalflow').kind).toBe('malformed');
  });

  it('removes the only server and keeps an empty mcpServers', () => {
    const text = `{\n  "mcpServers": {\n    "personalflow": ${OURS}\n  },\n  "theme": "dark"\n}\n`;
    expect(removed(text)).toBe(
      '{\n  "mcpServers": {},\n  "theme": "dark"\n}\n'
    );
  });

  it('removes the last child with the comma before it', () => {
    const text = `{\n  "mcpServers": {\n    "a": {"command": "a", "args": []},\n    "personalflow": ${OURS}\n  }\n}\n`;
    expect(removed(text)).toBe(
      '{\n  "mcpServers": {\n    "a": {"command": "a", "args": []}\n  }\n}\n'
    );
  });

  it('removes the first child with the comma after it', () => {
    const text = `{\n  "mcpServers": {\n    "personalflow": ${OURS},\n    "b": {"command": "b", "args": []}\n  }\n}\n`;
    expect(removed(text)).toBe(
      '{\n  "mcpServers": {\n    "b": {"command": "b", "args": []}\n  }\n}\n'
    );
  });

  it('removes a middle child and keeps both neighbours byte for byte', () => {
    const text = `{"mcpServers":{"a":{"command":"a","args":[]},"personalflow":${OURS},"b":{"command":"b","args":[ 1 ]}}}`;
    expect(removed(text)).toBe(
      '{"mcpServers":{"a":{"command":"a","args":[]},"b":{"command":"b","args":[ 1 ]}}}'
    );
  });

  it('keeps CRLF line ends and tab indent', () => {
    const text = `{\r\n\t"mcpServers": {\r\n\t\t"a": {"command": "a", "args": []},\r\n\t\t"personalflow": ${OURS}\r\n\t}\r\n}\r\n`;
    expect(removed(text)).toBe(
      '{\r\n\t"mcpServers": {\r\n\t\t"a": {"command": "a", "args": []}\r\n\t}\r\n}\r\n'
    );
  });

  it('placing then removing leaves the other servers as they were', () => {
    const original =
      '{\n    "mcpServers": {\n        "a": {\n            "command": "a",\n            "args": []\n        }\n    }\n}\n';
    expect(removed(placed(original))).toBe(original);
  });

  it('a second run on the result is absent (idempotent)', () => {
    const once = removed(`{"mcpServers":{"personalflow":${OURS}}}`);
    expect(planClaudeJsonRemoval(once, 'personalflow').kind).toBe('absent');
  });

  it('a personalflow entry that does not launch the proxy is not ours', () => {
    expect(
      planClaudeJsonRemoval(
        '{"mcpServers":{"personalflow":{"command":"npx","args":["other"]}}}',
        'personalflow'
      )
    ).toEqual({ kind: 'not_ours' });
  });

  it('a proxy entry under another key is reported with its key, untouched', () => {
    expect(
      planClaudeJsonRemoval(
        `{"mcpServers":{"personalflow-mcpb":${OURS}}}`,
        'personalflow'
      )
    ).toEqual({ kind: 'not_ours', existing_key: 'personalflow-mcpb' });
  });

  it('removes ours and names another proxy key left in place', () => {
    const plan = planClaudeJsonRemoval(
      `{"mcpServers":{"personalflow":${OURS},"pf-plugin":${OURS}}}`,
      'personalflow'
    );
    expect(plan).toEqual({
      kind: 'edit',
      text: `{"mcpServers":{"pf-plugin":${OURS}}}`,
      other_key: 'pf-plugin',
    });
  });

  it('refuses a duplicate key the edit cannot fully remove', () => {
    const text = `{"mcpServers":{"personalflow":${OURS},"personalflow":${OURS}}}`;
    expect(planClaudeJsonRemoval(text, 'personalflow').kind).toBe(
      'unsupported_layout'
    );
  });
});

describe('hasClaudeJsonProxyEntry', () => {
  it('is true only for personalflow launching the proxy', () => {
    expect(
      hasClaudeJsonProxyEntry(
        `{"mcpServers":{"personalflow":${OURS}}}`,
        'personalflow'
      )
    ).toBe(true);
    expect(hasClaudeJsonProxyEntry('{"mcpServers":{}}', 'personalflow')).toBe(
      false
    );
    expect(hasClaudeJsonProxyEntry('nope', 'personalflow')).toBe(false);
  });
});
