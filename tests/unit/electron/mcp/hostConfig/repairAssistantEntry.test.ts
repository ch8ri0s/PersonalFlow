// SPDX-License-Identifier: EUPL-1.2
/**
 * Launch repair of one entry (Story 92.9): only PersonalFLOW's own
 * `personalflow` entry that launches the proxy and differs from the render
 * is rewritten (backup kept, neighbours byte for byte). Absent stays absent,
 * entries that are not ours stay untouched, malformed files fail, a refused
 * render writes nothing. `mkdtemp` folders only.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockApp = vi.hoisted(() => ({
  isPackaged: false,
  getAppPath: vi.fn(() => '/repo'),
}));
vi.mock('electron', () => ({ app: mockApp }));

import {
  chmod,
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { renderHostConfigEntry } from '../../../../../src/electron/mcp/assistantHostTable';
import { repairAssistantEntry } from '../../../../../src/electron/mcp/hostConfig/repairAssistantEntry';
import {
  recordingFs,
  steppingClock,
  tempDir,
  type RecordingFs,
} from './recordingFs';

let root: string;
let fs: RecordingFs;
const realExecPath = process.execPath;

function env() {
  return {
    platform: 'darwin' as const,
    homeDir: join(root, 'home'),
    appDataDir: join(root, 'appData'),
    downloadsDir: join(root, 'Downloads'),
    fs,
    now: steppingClock(),
  };
}

const claudePath = () =>
  join(root, 'appData', 'Claude', 'claude_desktop_config.json');
const codexPath = () => join(root, 'home', '.codex', 'config.toml');

const OLD_SERVER = '/Applications/Old PersonalFLOW.app/dist-mcp/mcp/server.js';

function rendered(hostId: 'claude-desktop' | 'codex-cli') {
  const render = renderHostConfigEntry(hostId);
  if (!render?.ok) throw new Error('render refused');
  return render.entry;
}

async function put(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false
  );
}

const STALE_CLAUDE = `{
  "theme": "dark",
  "mcpServers": {
    "other": { "command": "node", "args": ["/x/other.js"] },
    "personalflow": {
      "command": "/Applications/Old PersonalFLOW.app/Contents/MacOS/PersonalFLOW",
      "args": ["${OLD_SERVER}", "--host", "claude-desktop"],
      "env": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  }
}
`;

const STALE_CODEX = `# my codex config
model = "o3"

[mcp_servers.other]
command = "node"
args = ["/x/other.js"] # keep me

[mcp_servers.personalflow]
command = "/gone/PersonalFLOW"
args = ["${OLD_SERVER}", "--host", "codex-cli"]

[profiles.work]
model = "gpt-5"
`;

beforeEach(async () => {
  root = await tempDir('repair');
  fs = recordingFs();
});
afterEach(async () => {
  await chmod(root, 0o700).catch(() => undefined);
  await rm(root, { recursive: true, force: true });
  Object.defineProperty(process, 'execPath', {
    value: realExecPath,
    configurable: true,
    writable: true,
  });
  mockApp.isPackaged = false;
  mockApp.getAppPath.mockReturnValue('/repo');
});

// Real tmpdir file I/O: under load on the shared self-hosted runners these
// exceeded the 5 s default (PR #1220, after #1210 covered the sibling files).
const HOST_FS_TEST_TIMEOUT_MS = 20_000;

describe('repairAssistantEntry', { timeout: HOST_FS_TEST_TIMEOUT_MS }, () => {
  it('Claude Desktop: a stale entry is rewritten with a backup; neighbours keep their bytes', async () => {
    await put(claudePath(), STALE_CLAUDE);
    const result = await repairAssistantEntry('claude-desktop', env());
    expect(result).toMatchObject({ status: 'repaired', path: claudePath() });
    const backup = (result as { backup_path: string }).backup_path;
    expect(await readFile(backup, 'utf8')).toBe(STALE_CLAUDE);

    const text = await readFile(claudePath(), 'utf8');
    const doc = JSON.parse(text);
    expect(doc.mcpServers.personalflow).toEqual(rendered('claude-desktop'));
    expect(doc.theme).toBe('dark');
    expect(text).toContain(
      '"other": { "command": "node", "args": ["/x/other.js"] }'
    );
    expect(fs.mutated.every((p) => p.startsWith(root))).toBe(true);

    // A second run finds it current: no write.
    fs = recordingFs();
    expect(await repairAssistantEntry('claude-desktop', env())).toEqual({
      status: 'current',
      path: claudePath(),
    });
    expect(fs.mutated).toEqual([]);
  });

  it('Codex: a stale table (command gone) is rewritten; comments and other tables stay byte for byte', async () => {
    await put(codexPath(), STALE_CODEX);
    const result = await repairAssistantEntry('codex-cli', env());
    expect(result).toMatchObject({ status: 'repaired', path: codexPath() });
    const text = await readFile(codexPath(), 'utf8');
    expect(text.startsWith('# my codex config\nmodel = "o3"\n')).toBe(true);
    expect(text).toContain(
      '[mcp_servers.other]\ncommand = "node"\nargs = ["/x/other.js"] # keep me\n'
    );
    expect(text).toContain('[profiles.work]\nmodel = "gpt-5"\n');
    expect(text).not.toContain('/gone/PersonalFLOW');
    expect(text).toContain(JSON.stringify(rendered('codex-cli').command));
    const backups = (await readdir(dirname(codexPath()))).filter((n) =>
      n.includes('personalflow-backup')
    );
    expect(backups).toHaveLength(1);
  });

  it('a current entry gets no write', async () => {
    const entry = rendered('claude-desktop');
    await put(
      claudePath(),
      JSON.stringify({ mcpServers: { personalflow: entry } }, null, 2)
    );
    expect(await repairAssistantEntry('claude-desktop', env())).toEqual({
      status: 'current',
      path: claudePath(),
    });
    expect(fs.mutated).toEqual([]);
  });

  it('no file: absent, nothing created', async () => {
    expect(await repairAssistantEntry('codex-cli', env())).toEqual({
      status: 'absent',
      path: codexPath(),
    });
    expect(await exists(codexPath())).toBe(false);
    expect(fs.mutated).toEqual([]);
  });

  it('a file without a personalflow entry (or empty): absent, untouched', async () => {
    const text = '{\n  "mcpServers": { "other": { "command": "node" } }\n}\n';
    await put(claudePath(), text);
    expect((await repairAssistantEntry('claude-desktop', env())).status).toBe(
      'absent'
    );
    await put(codexPath(), '');
    expect((await repairAssistantEntry('codex-cli', env())).status).toBe(
      'absent'
    );
    expect(await readFile(claudePath(), 'utf8')).toBe(text);
    expect(await readFile(codexPath(), 'utf8')).toBe('');
    expect(fs.mutated).toEqual([]);
  });

  it('a personalflow entry that does not launch the proxy is not ours: untouched', async () => {
    const text = `[mcp_servers.personalflow]\ncommand = "my-own-thing"\nargs = ["serve"]\n`;
    await put(codexPath(), text);
    expect(await repairAssistantEntry('codex-cli', env())).toEqual({
      status: 'not_ours',
      path: codexPath(),
    });
    expect(await readFile(codexPath(), 'utf8')).toBe(text);
    expect(fs.mutated).toEqual([]);
  });

  it('a proxy entry under another key (.mcpb) is left alone, alone or next to a stale personalflow', async () => {
    const mcpb = JSON.stringify(
      {
        mcpServers: {
          'personalflow-mcpb': { command: 'x', args: [OLD_SERVER] },
        },
      },
      null,
      2
    );
    await put(claudePath(), mcpb);
    expect((await repairAssistantEntry('claude-desktop', env())).status).toBe(
      'not_ours'
    );
    expect(await readFile(claudePath(), 'utf8')).toBe(mcpb);

    const both = JSON.stringify(
      {
        mcpServers: {
          'personalflow-mcpb': { command: 'x', args: [OLD_SERVER] },
          personalflow: { command: 'y', args: [OLD_SERVER] },
        },
      },
      null,
      2
    );
    await put(claudePath(), both);
    expect((await repairAssistantEntry('claude-desktop', env())).status).toBe(
      'not_ours'
    );
    expect(await readFile(claudePath(), 'utf8')).toBe(both);
    expect(fs.mutated).toEqual([]);
  });

  it('a malformed file fails (retryable, with its path) and is untouched', async () => {
    await put(claudePath(), '{ "mcpServers": ');
    expect(await repairAssistantEntry('claude-desktop', env())).toEqual({
      status: 'failed',
      code: 'CONFIG_MALFORMED',
      retryable: true,
      path: claudePath(),
    });
    expect(await readFile(claudePath(), 'utf8')).toBe('{ "mcpServers": ');
    expect(fs.mutated).toEqual([]);
  });

  it('a symlinked or read-only file fails and is untouched', async () => {
    const real = join(root, 'real.toml');
    await writeFile(real, STALE_CODEX);
    await mkdir(dirname(codexPath()), { recursive: true });
    await symlink(real, codexPath());
    expect(await repairAssistantEntry('codex-cli', env())).toMatchObject({
      status: 'failed',
      code: 'CONFIG_SYMLINK',
    });
    await put(claudePath(), STALE_CLAUDE);
    await chmod(claudePath(), 0o444);
    expect(await repairAssistantEntry('claude-desktop', env())).toMatchObject({
      status: 'failed',
      code: 'CONFIG_READ_ONLY',
    });
    expect(await readFile(real, 'utf8')).toBe(STALE_CODEX);
    expect(fs.mutated).toEqual([]);
  });

  it('a refused render (translocated app) is skipped before any fs call', async () => {
    await put(claudePath(), STALE_CLAUDE);
    mockApp.isPackaged = true;
    mockApp.getAppPath.mockReturnValue(
      '/private/var/folders/x/AppTranslocation/ABC/d/PersonalFLOW.app/Contents/Resources/app.asar'
    );
    Object.defineProperty(process, 'execPath', {
      value:
        '/private/var/folders/x/AppTranslocation/ABC/d/PersonalFLOW.app/Contents/MacOS/PersonalFLOW',
      configurable: true,
      writable: true,
    });
    const lstat = vi.fn(fs.lstat);
    fs = recordingFs({ lstat });
    expect(await repairAssistantEntry('claude-desktop', env())).toEqual({
      status: 'skipped',
    });
    expect(lstat).not.toHaveBeenCalled();
    expect(await readFile(claudePath(), 'utf8')).toBe(STALE_CLAUDE);
  });

  it('a platform without a location is skipped', async () => {
    expect(
      await repairAssistantEntry('claude-desktop', {
        ...env(),
        platform: 'linux',
      })
    ).toEqual({ status: 'skipped' });
    expect(fs.mutated).toEqual([]);
  });
});
