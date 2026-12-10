// SPDX-License-Identifier: EUPL-1.2
/**
 * Codex TOML removal (Story 92.8): the `[mcp_servers.personalflow]` lines
 * and their subtables are dropped as text; comments, other tables, CRLF and
 * the rest stay byte for byte, and place-then-remove restores the file.
 */
import { describe, it, expect } from 'vitest';
import {
  hasCodexTomlProxyEntry,
  planCodexTomlEntry,
  planCodexTomlRemoval,
  renderCodexTomlTable,
} from '../../../../../src/electron/mcp/hostConfig/codexTomlEntry';
import type { HostConfigEntry } from '../../../../../src/electron/mcp/assistantHostTable';

const ENTRY: HostConfigEntry = {
  command: '/Applications/PersonalFLOW.app/Contents/MacOS/PersonalFLOW',
  args: ['/x/dist-mcp/mcp/server.js', '--host', 'codex-cli'],
  env: { ELECTRON_RUN_AS_NODE: '1' },
};
const TABLE = renderCodexTomlTable('personalflow', ENTRY);

function removed(text: string | null): string {
  const plan = planCodexTomlRemoval(text, 'personalflow');
  if (plan.kind !== 'edit') throw new Error(`expected edit, got ${plan.kind}`);
  return plan.text;
}

function placed(text: string | null): string {
  const plan = planCodexTomlEntry(text, 'personalflow', ENTRY);
  if (plan.kind !== 'edit') throw new Error(`expected edit, got ${plan.kind}`);
  return plan.text;
}

describe('planCodexTomlRemoval', () => {
  it('a missing or empty file, or no entry, is absent', () => {
    expect(planCodexTomlRemoval(null, 'personalflow')).toEqual({
      kind: 'absent',
    });
    expect(planCodexTomlRemoval('', 'personalflow').kind).toBe('absent');
    expect(planCodexTomlRemoval('model = "o3"\n', 'personalflow').kind).toBe(
      'absent'
    );
  });

  it('malformed TOML is malformed', () => {
    expect(planCodexTomlRemoval('[broken', 'personalflow').kind).toBe(
      'malformed'
    );
  });

  it('drops the entry lines; other tables and comments stay', () => {
    const text = [
      '# my Codex config',
      'model = "o3" # inline comment',
      '',
      '[mcp_servers.other]',
      'command = "other"',
      '',
      TABLE,
      '',
      '# trailing note',
      '[profiles.fast]',
      'model = "o4-mini"',
      '',
    ].join('\n');
    expect(removed(text)).toBe(
      [
        '# my Codex config',
        'model = "o3" # inline comment',
        '',
        '[mcp_servers.other]',
        'command = "other"',
        '',
        '# trailing note',
        '[profiles.fast]',
        'model = "o4-mini"',
        '',
      ].join('\n')
    );
  });

  it('drops the subtables of the entry too', () => {
    const text = [
      'a = 1',
      '',
      '[mcp_servers.personalflow]',
      'command = "x"',
      'args = ["/x/dist-mcp/mcp/server.js"]',
      '',
      '[mcp_servers.personalflow.env]',
      'ELECTRON_RUN_AS_NODE = "1"',
      '',
      '[tools]',
      'web = true',
      '',
    ].join('\n');
    expect(removed(text)).toBe(
      ['a = 1', '', '[tools]', 'web = true', ''].join('\n')
    );
  });

  it('keeps CRLF line ends', () => {
    const text = `model = "o3"\r\n\r\n${TABLE.replaceAll('\n', '\r\n')}\r\n`;
    expect(removed(text)).toBe('model = "o3"\r\n');
  });

  it('place then remove restores a file ending in a newline', () => {
    for (const original of [
      'model = "o3"\n',
      '# only a comment\n[profiles.x]\nmodel = "y"\n',
    ]) {
      expect(removed(placed(original))).toBe(original);
    }
  });

  it('place then remove on a file without a final newline adds one', () => {
    expect(removed(placed('model = "o3"'))).toBe('model = "o3"\n');
  });

  it('place then remove on a file ending in a blank line keeps one newline', () => {
    // The append reuses that blank line as its separator, so the result is
    // the same as for a file ending in one newline.
    expect(removed(placed('model = "o3"\n\n'))).toBe('model = "o3"\n');
  });

  it('place then remove on a new file leaves it empty', () => {
    expect(removed(placed(null))).toBe('');
  });

  it('a second run on the result is absent (idempotent)', () => {
    const once = removed(`a = 1\n\n${TABLE}\n`);
    expect(planCodexTomlRemoval(once, 'personalflow').kind).toBe('absent');
  });

  it('a personalflow entry that does not launch the proxy is not ours', () => {
    expect(
      planCodexTomlRemoval(
        '[mcp_servers.personalflow]\ncommand = "npx"\nargs = ["x"]\n',
        'personalflow'
      )
    ).toEqual({ kind: 'not_ours' });
  });

  it('a proxy entry under another key is reported with its key', () => {
    expect(
      planCodexTomlRemoval(
        '[mcp_servers.pf-hand]\ncommand = "x"\nargs = ["/p/dist-mcp/mcp/server.js"]\n',
        'personalflow'
      )
    ).toEqual({ kind: 'not_ours', existing_key: 'pf-hand' });
  });

  it('an inline entry is a layout a line edit cannot change', () => {
    expect(
      planCodexTomlRemoval(
        'mcp_servers = { personalflow = { command = "x", args = ["/p/dist-mcp/mcp/server.js"] } }\n',
        'personalflow'
      ).kind
    ).toBe('unsupported_layout');
    expect(
      planCodexTomlRemoval(
        '[mcp_servers]\npersonalflow.command = "x"\npersonalflow.args = ["/p/dist-mcp/mcp/server.js"]\n',
        'personalflow'
      ).kind
    ).toBe('unsupported_layout');
  });
});

describe('hasCodexTomlProxyEntry', () => {
  it('is true only for personalflow launching the proxy', () => {
    expect(hasCodexTomlProxyEntry(`${TABLE}\n`, 'personalflow')).toBe(true);
    expect(hasCodexTomlProxyEntry('a = 1\n', 'personalflow')).toBe(false);
    expect(hasCodexTomlProxyEntry('[x', 'personalflow')).toBe(false);
  });
});
