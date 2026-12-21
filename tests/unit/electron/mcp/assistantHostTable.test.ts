// SPDX-License-Identifier: EUPL-1.2
/**
 * The AD-26 host table (Story 92.1).
 *
 * The inline snapshot is the CI gate on the table's contents: a new row, a
 * moved file or a changed `--host` id shows up as a reviewed diff. The
 * validator test is the gate on one config file + key mapped to two ids.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockApp = vi.hoisted(() => ({
  isPackaged: false,
  getAppPath: vi.fn(() => '/repo'),
}));
vi.mock('electron', () => ({ app: mockApp }));

import {
  ASSISTANT_HOST_TABLE,
  assertOneIdPerConfigEntry,
  codexTomlRow,
  findHostRow,
  renderHostConfigEntry,
  resolveHostConfigLocation,
  type AssistantHostRow,
} from '../../../../src/electron/mcp/assistantHostTable';
import {
  MCP_SERVER_KEY,
  buildCodexSnippet,
} from '../../../../src/electron/mcp/mcpLaunchConfig';
import { ASSISTANT_HOST_IDS } from '../../../../src/shared/agentSurface/agentSurfaceTypes';
import { paths } from '../../../../src/config/applicationPaths';

const realExecPath = process.execPath;

function setExecPath(value: string) {
  Object.defineProperty(process, 'execPath', {
    value,
    configurable: true,
    writable: true,
  });
}

function claudeRow(): AssistantHostRow {
  const row = findHostRow('claude-desktop');
  if (!row) throw new Error('missing claude-desktop row');
  return row;
}

afterEach(() => {
  setExecPath(realExecPath);
  mockApp.isPackaged = false;
  mockApp.getAppPath.mockReturnValue('/repo');
});

describe('ASSISTANT_HOST_TABLE', () => {
  it('has exactly the Claude Desktop row and the shared ChatGPT/Codex row', () => {
    expect(ASSISTANT_HOST_TABLE).toMatchInlineSnapshot(`
      [
        {
          "format": "claude-json",
          "hostId": "claude-desktop",
          "labelHostId": "claude-desktop",
          "platforms": {
            "darwin": {
              "base": "appData",
              "segments": [
                "Claude",
                "claude_desktop_config.json",
              ],
              "verification": "verified",
            },
            "win32": {
              "base": "appData",
              "segments": [
                "Claude",
                "claude_desktop_config.json",
              ],
              "verification": "not-verified",
            },
          },
          "serverKey": "personalflow",
        },
        {
          "format": "codex-toml",
          "hostId": "codex-cli",
          "labelHostId": "chatgpt-desktop",
          "platforms": {
            "darwin": {
              "base": "home",
              "segments": [
                ".codex",
                "config.toml",
              ],
              "verification": "verified",
            },
            "win32": {
              "base": "home",
              "segments": [
                ".codex",
                "config.toml",
              ],
              "verification": "not-verified",
            },
          },
          "serverKey": "personalflow",
        },
      ]
    `);
  });

  it('maps one config file and key to one id (the real table passes)', () => {
    expect(() => assertOneIdPerConfigEntry(ASSISTANT_HOST_TABLE)).not.toThrow();
  });

  it('rejects a table that maps one file and key to two ids, naming both', () => {
    const codex = codexTomlRow();
    const duplicate: AssistantHostRow = {
      ...codex,
      hostId: 'cursor',
      labelHostId: 'cursor',
    };
    expect(() =>
      assertOneIdPerConfigEntry([...ASSISTANT_HOST_TABLE, duplicate])
    ).toThrow(/codex-cli.*cursor/);
  });

  it('rejects a table that gives one id two rows', () => {
    const codex = codexTomlRow();
    expect(() =>
      assertOneIdPerConfigEntry([
        ...ASSISTANT_HOST_TABLE,
        { ...codex, serverKey: 'other' },
      ])
    ).toThrow(/two rows for codex-cli/);
  });

  it('accepts the same file under a different key', () => {
    const codex = codexTomlRow();
    expect(() =>
      assertOneIdPerConfigEntry([
        ...ASSISTANT_HOST_TABLE,
        { ...codex, hostId: 'cursor', serverKey: 'other' },
      ])
    ).not.toThrow();
  });

  it('uses the personalflow key and a --host id on every row', () => {
    for (const row of ASSISTANT_HOST_TABLE) {
      expect(row.serverKey).toBe(MCP_SERVER_KEY);
      expect(ASSISTANT_HOST_IDS).toContain(row.hostId);
    }
  });

  it('maps no file to chatgpt-desktop, which stays a label id', () => {
    expect(ASSISTANT_HOST_IDS).toContain('chatgpt-desktop');
    expect(ASSISTANT_HOST_TABLE.map((row) => row.hostId)).not.toContain(
      'chatgpt-desktop'
    );
    expect(codexTomlRow()).toMatchObject({
      hostId: 'codex-cli',
      labelHostId: 'chatgpt-desktop',
    });
    expect(findHostRow('chatgpt-desktop')).toBeUndefined();
  });

  it('maps no file to other-assistant: a copyable setup only (Story 92.7)', () => {
    expect(ASSISTANT_HOST_IDS).toContain('other-assistant');
    expect(ASSISTANT_HOST_TABLE.map((row) => row.hostId)).not.toContain(
      'other-assistant'
    );
    expect(ASSISTANT_HOST_TABLE.map((row) => row.labelHostId)).not.toContain(
      'other-assistant'
    );
    expect(findHostRow('other-assistant')).toBeUndefined();
  });

  it('marks every Windows location not-verified (Story 70.9)', () => {
    for (const row of ASSISTANT_HOST_TABLE) {
      expect(row.platforms.win32.verification).toBe('not-verified');
    }
  });

  it('has no row for a snippet-only host', () => {
    for (const host of ['claude-code', 'cursor', 'goose'] as const) {
      expect(findHostRow(host)).toBeUndefined();
    }
  });

  it('feeds the Codex snippet its --host id from the codex row', () => {
    const snippet = buildCodexSnippet(codexTomlRow().hostId)!;
    const args = JSON.parse(snippet.split('\n')[2].replace(/^args = /, ''));
    expect(args[args.indexOf('--host') + 1]).toBe(codexTomlRow().hostId);
  });
});

describe('resolveHostConfigLocation', () => {
  it('macOS: Application Support for Claude, ~/.codex for ChatGPT/Codex', () => {
    const input = {
      platform: 'darwin' as const,
      homeDir: '/Users/u',
      appDataDir: '/Users/u/Library/Application Support',
    };
    expect(resolveHostConfigLocation(claudeRow(), input)).toEqual({
      path: '/Users/u/Library/Application Support/Claude/claude_desktop_config.json',
      verification: 'verified',
    });
    expect(resolveHostConfigLocation(codexTomlRow(), input)).toEqual({
      path: '/Users/u/.codex/config.toml',
      verification: 'verified',
    });
  });

  it('Windows: %APPDATA% and %USERPROFILE%, not-verified', () => {
    const input = {
      platform: 'win32' as const,
      homeDir: '%USERPROFILE%',
      appDataDir: '%APPDATA%',
    };
    expect(resolveHostConfigLocation(claudeRow(), input)).toEqual({
      path: String.raw`%APPDATA%\Claude\claude_desktop_config.json`,
      verification: 'not-verified',
    });
    expect(resolveHostConfigLocation(codexTomlRow(), input)).toEqual({
      path: String.raw`%USERPROFILE%\.codex\config.toml`,
      verification: 'not-verified',
    });
  });

  it('any other platform: no location', () => {
    expect(
      resolveHostConfigLocation(codexTomlRow(), {
        platform: 'linux',
        homeDir: '/home/u',
        appDataDir: '/home/u/.config',
      })
    ).toBeNull();
  });
});

describe('renderHostConfigEntry', () => {
  beforeEach(() => {
    mockApp.isPackaged = true;
    mockApp.getAppPath.mockReturnValue(
      '/Applications/PersonalFLOW.app/Contents/Resources/app.asar'
    );
    setExecPath('/Applications/PersonalFLOW.app/Contents/MacOS/PersonalFLOW');
  });

  it('packaged in /Applications: the app executable as the stdio proxy', () => {
    const serverPath =
      '/Applications/PersonalFLOW.app/Contents/Resources/app.asar.unpacked/dist-mcp/mcp/server.js';
    expect(renderHostConfigEntry('claude-desktop')).toEqual({
      ok: true,
      hostId: 'claude-desktop',
      format: 'claude-json',
      serverKey: 'personalflow',
      entry: {
        command: '/Applications/PersonalFLOW.app/Contents/MacOS/PersonalFLOW',
        args: [
          serverPath,
          '--descriptor',
          paths.agentLedgerDescriptorPath,
          '--host',
          'claude-desktop',
          '--profile',
          'full',
        ],
        env: { ELECTRON_RUN_AS_NODE: '1' },
      },
    });
    expect(renderHostConfigEntry('codex-cli')).toMatchObject({
      ok: true,
      hostId: 'codex-cli',
      format: 'codex-toml',
    });
  });

  it('translocated: refused with the reason', () => {
    const base =
      '/private/var/folders/ab/xyz/T/AppTranslocation/1234/d/PersonalFLOW.app';
    setExecPath(`${base}/Contents/MacOS/PersonalFLOW`);
    mockApp.getAppPath.mockReturnValue(`${base}/Contents/Resources/app.asar`);
    expect(renderHostConfigEntry('claude-desktop')).toEqual({
      ok: false,
      hostId: 'claude-desktop',
      refusal: 'translocated',
    });
  });

  it.each([
    '/opt/homebrew/Cellar/personalflow/1.2.3/PersonalFLOW',
    '/repo/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron',
  ])('toolchain path %s: refused as unstable-path', (execPath) => {
    setExecPath(execPath);
    expect(renderHostConfigEntry('codex-cli')).toEqual({
      ok: false,
      hostId: 'codex-cli',
      refusal: 'unstable-path',
    });
  });

  it('dev checkout: dev Electron as Node, not refused', () => {
    mockApp.isPackaged = false;
    mockApp.getAppPath.mockReturnValue('/repo');
    setExecPath('/repo/node_modules/electron/dist/Electron');
    const render = renderHostConfigEntry('codex-cli');
    expect(render).toMatchObject({
      ok: true,
      entry: {
        command: '/repo/node_modules/electron/dist/Electron',
        env: { ELECTRON_RUN_AS_NODE: '1' },
      },
    });
  });

  it('a host without a row renders nothing', () => {
    expect(renderHostConfigEntry('claude-code')).toBeNull();
    expect(renderHostConfigEntry('chatgpt-desktop')).toBeNull();
    expect(renderHostConfigEntry('other-assistant')).toBeNull();
  });
});
