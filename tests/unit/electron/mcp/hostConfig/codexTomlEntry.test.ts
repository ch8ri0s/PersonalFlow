// SPDX-License-Identifier: EUPL-1.2
/**
 * Codex TOML placement (Story 92.3): a text edit of the
 * `[mcp_servers.personalflow]` table only; comments, multi-line strings,
 * arrays and CRLF stay byte for byte.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

const mockApp = vi.hoisted(() => ({
  isPackaged: false,
  getAppPath: vi.fn(() => '/repo'),
}));
vi.mock('electron', () => ({ app: mockApp }));

import { parse } from 'smol-toml';
import {
  hasCodexTomlEntry,
  planCodexTomlEntry,
  renderCodexTomlTable,
} from '../../../../../src/electron/mcp/hostConfig/codexTomlEntry';
import {
  codexTomlRow,
  renderHostConfigEntry,
  type HostConfigEntry,
} from '../../../../../src/electron/mcp/assistantHostTable';
import { buildCodexSnippet } from '../../../../../src/electron/mcp/mcpLaunchConfig';

const ENTRY: HostConfigEntry = {
  command: '/Applications/PersonalFLOW.app/Contents/MacOS/PersonalFLOW',
  args: [
    '/x/dist-mcp/mcp/server.js',
    '--host',
    'codex-cli',
    '--profile',
    'full',
  ],
  env: { ELECTRON_RUN_AS_NODE: '1' },
};
const TABLE = renderCodexTomlTable('personalflow', ENTRY);

function editText(text: string | null): string {
  const plan = planCodexTomlEntry(text, 'personalflow', ENTRY);
  if (plan.kind !== 'edit') throw new Error(`expected edit, got ${plan.kind}`);
  return plan.text;
}

const realExecPath = process.execPath;
afterEach(() => {
  Object.defineProperty(process, 'execPath', {
    value: realExecPath,
    configurable: true,
    writable: true,
  });
  mockApp.isPackaged = false;
});

describe('renderCodexTomlTable', () => {
  it('matches buildCodexSnippet byte for byte (dev)', () => {
    const render = renderHostConfigEntry(codexTomlRow().hostId);
    if (!render?.ok) throw new Error('expected a render');
    expect(renderCodexTomlTable(render.serverKey, render.entry)).toBe(
      buildCodexSnippet('codex-cli')
    );
  });

  it('matches buildCodexSnippet byte for byte (packaged, with env)', () => {
    mockApp.isPackaged = true;
    mockApp.getAppPath.mockReturnValue(
      '/Applications/PersonalFLOW.app/Contents/Resources/app.asar'
    );
    Object.defineProperty(process, 'execPath', {
      value: '/Applications/PersonalFLOW.app/Contents/MacOS/PersonalFLOW',
      configurable: true,
      writable: true,
    });
    const render = renderHostConfigEntry('codex-cli');
    if (!render?.ok) throw new Error('expected a render');
    expect(render.entry.env).toEqual({ ELECTRON_RUN_AS_NODE: '1' });
    expect(renderCodexTomlTable(render.serverKey, render.entry)).toBe(
      buildCodexSnippet('codex-cli')
    );
  });
});

describe('planCodexTomlEntry', () => {
  it('creates a file holding only the table', () => {
    expect(editText(null)).toBe(`${TABLE}\n`);
    expect(editText('')).toBe(`${TABLE}\n`);
  });

  it('appends after other tables, keeping comments, multi-line strings and arrays', () => {
    const original = [
      '# Codex config',
      'model = "o4"  # inline comment',
      'instructions = """',
      '[mcp_servers.personalflow]',
      'not a header: inside a string',
      '"""',
      "literal = '''",
      "[fake] '' still inside",
      "'''",
      '',
      '[mcp_servers.other]',
      'command = "other"',
      'args = [',
      '  "a", # comment',
      '  "]",',
      ']',
      '',
      '# trailing comment',
    ].join('\n');
    const text = editText(original);
    expect(text).toBe(`${original}\n\n${TABLE}\n`);
    const parsed = parse(text) as any;
    expect(parsed.mcp_servers.other.args).toEqual(['a', ']']);
    expect(parsed.instructions).toContain('[mcp_servers.personalflow]');
  });

  it('adds a newline when the file does not end with one', () => {
    expect(editText('a = 1')).toBe(`a = 1\n\n${TABLE}\n`);
    expect(editText('a = 1\n\n')).toBe(`a = 1\n\n${TABLE}\n`);
  });

  it('replaces a stale table in place, keeping the comment of the next table', () => {
    const before =
      '# top\n[mcp_servers.personalflow]\n# old note\ncommand = "node"\nargs = [\n  "old",\n]\n\n# about other\n[mcp_servers.other]\ncommand = "o"\n';
    const text = editText(before);
    expect(text).toBe(
      `# top\n${TABLE}\n\n# about other\n[mcp_servers.other]\ncommand = "o"\n`
    );
  });

  it('removes non-contiguous subtables of the entry', () => {
    const before =
      '[mcp_servers.personalflow]\ncommand = "node"\nargs = []\n\n[other]\nx = 1\n\n[mcp_servers.personalflow.env]\nFOO = "bar"\n';
    const text = editText(before);
    expect(text).toBe(`${TABLE}\n\n[other]\nx = 1\n\n`);
    expect((parse(text) as any).mcp_servers.personalflow.env).toEqual(
      ENTRY.env
    );
  });

  it('accepts a quoted header key', () => {
    const before =
      '[ mcp_servers . "personalflow" ]  # mine\ncommand = "node"\nargs = []\n';
    expect(editText(before)).toBe(`${TABLE}\n`);
  });

  it('keeps CRLF', () => {
    const before =
      'a = 1\r\n[mcp_servers.personalflow]\r\ncommand = "node"\r\nargs = []\r\n';
    const text = editText(before);
    expect(text).toBe(`a = 1\r\n${TABLE.split('\n').join('\r\n')}\r\n`);
    const appended = editText('a = 1\r\n');
    expect(appended).toBe(`a = 1\r\n\r\n${TABLE.split('\n').join('\r\n')}\r\n`);
  });

  it('is unchanged on a second run, and for a reformatted but equal entry', () => {
    const once = editText('# keep\nmodel = "x"\n');
    expect(planCodexTomlEntry(once, 'personalflow', ENTRY)).toEqual({
      kind: 'unchanged',
    });
    const reformatted = `[mcp_servers.personalflow]\nargs = ${JSON.stringify(ENTRY.args)}\ncommand = ${JSON.stringify(ENTRY.command)}\n[mcp_servers.personalflow.env]\nELECTRON_RUN_AS_NODE = "1"\n`;
    expect(planCodexTomlEntry(reformatted, 'personalflow', ENTRY)).toEqual({
      kind: 'unchanged',
    });
  });

  it('reports another key that launches the proxy', () => {
    const before =
      '[mcp_servers.personalflow-x]\ncommand = "x"\nargs = ["/a/dist-mcp/mcp/server.js"]\n';
    expect(planCodexTomlEntry(before, 'personalflow', ENTRY)).toEqual({
      kind: 'already_present',
      existing_key: 'personalflow-x',
    });
  });

  it('refuses malformed TOML', () => {
    expect(
      planCodexTomlEntry('[mcp_servers\n', 'personalflow', ENTRY).kind
    ).toBe('malformed');
    expect(
      planCodexTomlEntry('a = 1\na = 2\n', 'personalflow', ENTRY).kind
    ).toBe('malformed');
  });

  it.each([
    [
      'inline personalflow',
      '[mcp_servers]\npersonalflow = { command = "node" }\n',
    ],
    [
      'dotted personalflow under mcp_servers',
      '[mcp_servers]\npersonalflow.command = "node"\n',
    ],
    [
      'dotted personalflow at the root',
      'mcp_servers.personalflow.command = "node"\n',
    ],
    ['inline mcp_servers', 'mcp_servers = { other = { command = "o" } }\n'],
    ['array of tables', '[[mcp_servers.personalflow]]\ncommand = "node"\n'],
  ])('refuses an unsupported layout: %s', (_label, before) => {
    expect(planCodexTomlEntry(before, 'personalflow', ENTRY).kind).toBe(
      'unsupported_layout'
    );
  });

  it('accepts other servers defined with dotted keys', () => {
    const before = '[mcp_servers]\nother.command = "o"\n';
    const text = editText(before);
    expect(text).toBe(`${before}\n${TABLE}\n`);
  });
});

describe('hasCodexTomlEntry', () => {
  it('is true only for the current entry', () => {
    expect(hasCodexTomlEntry(editText(null), 'personalflow', ENTRY)).toBe(true);
    expect(hasCodexTomlEntry('a = 1\n', 'personalflow', ENTRY)).toBe(false);
    expect(hasCodexTomlEntry('[[', 'personalflow', ENTRY)).toBe(false);
  });
});
