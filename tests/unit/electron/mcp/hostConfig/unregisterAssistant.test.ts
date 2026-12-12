// SPDX-License-Identifier: EUPL-1.2
/**
 * Removing PersonalFLOW from one assistant (Story 92.8): the server step
 * (`removeHostEntry`), the Codex skills step (`removeCodexSkills`) and the
 * glue (`unregisterAssistant`), on `mkdtemp` folders only.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockApp = vi.hoisted(() => ({
  isPackaged: false,
  getAppPath: vi.fn(() => '/repo'),
}));
vi.mock('electron', () => ({ app: mockApp }));

vi.mock('../../../../../src/mcp/skill/skillPack', () => ({
  SKILL_PACK_FILE_NAME: 'use-personalflow.zip',
  renderSkillPackFiles: (markdown: string) => [
    { path: 'use-personalflow/SKILL.md', content: markdown },
    { path: 'use-personalflow/refs/tools.md', content: 'tools' },
  ],
  renderSkillPackZip: () => Buffer.from('ZIP'),
}));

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
import { join } from 'node:path';
import { registerAssistant } from '../../../../../src/electron/mcp/hostConfig/registerAssistant';
import { unregisterAssistant } from '../../../../../src/electron/mcp/hostConfig/unregisterAssistant';
import { removeHostEntry } from '../../../../../src/electron/mcp/hostConfig/hostEntryRemoval';
import { removeCodexSkills } from '../../../../../src/electron/mcp/hostConfig/skillsPlacement';
import {
  recordingFs,
  steppingClock,
  tempDir,
  type RecordingFs,
} from './recordingFs';

let root: string;
let fs: RecordingFs;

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
const skillsRoot = () => join(root, 'home', '.agents', 'skills');
const PROXY = { command: 'x', args: ['/p/dist-mcp/mcp/server.js'] };

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false
  );
}

beforeEach(async () => {
  root = await tempDir('unreg');
  fs = recordingFs();
});
afterEach(async () => {
  await chmod(root, 0o700).catch(() => undefined);
  await rm(root, { recursive: true, force: true });
});

// Real tmpdir file I/O plus first-use dynamic imports: under load on the shared
// self-hosted runners these exceeded the 5 s default (seen on PRs #1194, #1201).
const HOST_FS_TEST_TIMEOUT_MS = 20_000;

describe('unregisterAssistant', { timeout: HOST_FS_TEST_TIMEOUT_MS }, () => {
  it('Codex: entry lines removed, other tables kept, pack files and empty folders removed', async () => {
    await mkdir(join(root, 'home', '.codex'), { recursive: true });
    const original = '# mine\nmodel = "o3"\n\n[profiles.x]\nmodel = "y"\n';
    await writeFile(codexPath(), original);
    await registerAssistant('codex-cli', env());
    expect(
      await exists(join(skillsRoot(), 'use-personalflow', 'refs', 'tools.md'))
    ).toBe(true);

    fs = recordingFs();
    const result = await unregisterAssistant('codex-cli', env());
    expect(result.host_id).toBe('codex-cli');
    expect(result.server).toMatchObject({
      status: 'removed',
      path: codexPath(),
    });
    expect(result.server).toHaveProperty('backup_path');
    expect(result.skills).toEqual({ status: 'removed', path: skillsRoot() });
    expect(await readFile(codexPath(), 'utf8')).toBe(original);
    expect(await readdir(skillsRoot())).toEqual([]);
    expect(fs.mutated.every((p) => p.startsWith(root))).toBe(true);

    // A second run gives the same file and touches nothing.
    fs = recordingFs();
    const again = await unregisterAssistant('codex-cli', env());
    expect(again.server).toEqual({ status: 'absent', path: codexPath() });
    expect(again.skills).toEqual({ status: 'absent', path: skillsRoot() });
    expect(fs.mutated).toEqual([]);
    expect(await readFile(codexPath(), 'utf8')).toBe(original);
  });

  it('Codex: a file the user added keeps its folder', async () => {
    await registerAssistant('codex-cli', env());
    const mine = join(skillsRoot(), 'use-personalflow', 'NOTES.md');
    await writeFile(mine, 'mine');
    const result = await unregisterAssistant('codex-cli', env());
    expect(result.skills.status).toBe('removed');
    expect(await readFile(mine, 'utf8')).toBe('mine');
    expect(await readdir(join(skillsRoot(), 'use-personalflow'))).toEqual([
      'NOTES.md',
    ]);
  });

  it('Claude Desktop: entry removed with a backup; skills are manual; the ZIP stays', async () => {
    await registerAssistant('claude-desktop', env());
    const zip = join(root, 'Downloads', 'use-personalflow.zip');
    expect(await exists(zip)).toBe(true);

    const result = await unregisterAssistant('claude-desktop', env());
    expect(result.server).toMatchObject({
      status: 'removed',
      path: claudePath(),
    });
    const backup =
      result.server.status === 'removed' ? result.server.backup_path : null;
    expect(backup).not.toBeNull();
    expect(await exists(backup!)).toBe(true);
    expect(result.skills).toEqual({ status: 'manual', path: null });
    expect(JSON.parse(await readFile(claudePath(), 'utf8'))).toEqual({
      mcpServers: {},
    });
    expect(await exists(zip)).toBe(true);
  });

  it('revoking Claude Desktop leaves the Codex config and skills unchanged', async () => {
    await registerAssistant('codex-cli', env());
    await registerAssistant('claude-desktop', env());
    const codexBefore = await readFile(codexPath(), 'utf8');
    fs = recordingFs();
    await unregisterAssistant('claude-desktop', env());
    expect(await readFile(codexPath(), 'utf8')).toBe(codexBefore);
    expect(
      await exists(join(skillsRoot(), 'use-personalflow', 'SKILL.md'))
    ).toBe(true);
    expect(fs.mutated.some((p) => p.includes('.codex'))).toBe(false);
    expect(fs.mutated.some((p) => p.includes('.agents'))).toBe(false);
  });

  it('a proxy entry under another key is manual, with key and path, untouched', async () => {
    await mkdir(join(root, 'appData', 'Claude'), { recursive: true });
    const text = JSON.stringify({ mcpServers: { 'personalflow-mcpb': PROXY } });
    await writeFile(claudePath(), text);
    const result = await unregisterAssistant('claude-desktop', env());
    expect(result.server).toEqual({
      status: 'manual',
      reason: 'other_key',
      path: claudePath(),
      existing_key: 'personalflow-mcpb',
    });
    expect(await readFile(claudePath(), 'utf8')).toBe(text);
  });

  it('a host without a row is manual and touches nothing', async () => {
    for (const hostId of [
      'other-assistant',
      'legacy-unnamed',
      'cursor',
      'chatgpt-desktop',
    ] as const) {
      expect(await unregisterAssistant(hostId, env())).toEqual({
        host_id: hostId,
        server: { status: 'manual', reason: 'no_row', path: null },
        skills: { status: 'skipped' },
      });
    }
    expect(fs.mutated).toEqual([]);
  });

  it('a malformed config fails retryable, yet the skills are still removed', async () => {
    await registerAssistant('codex-cli', env());
    await writeFile(codexPath(), '[broken');
    const result = await unregisterAssistant('codex-cli', env());
    expect(result.server).toEqual({
      status: 'failed',
      code: 'CONFIG_MALFORMED',
      retryable: true,
      path: codexPath(),
    });
    expect(result.skills.status).toBe('removed');
    expect(await readFile(codexPath(), 'utf8')).toBe('[broken');
  });
});

describe('removeHostEntry', { timeout: HOST_FS_TEST_TIMEOUT_MS }, () => {
  const input = () => ({
    format: 'claude-json' as const,
    path: claudePath(),
    serverKey: 'personalflow',
  });
  const deps = () => ({ fs, now: steppingClock() });

  async function writeOurs(prefix = ''): Promise<void> {
    await mkdir(join(root, 'appData', 'Claude'), { recursive: true });
    await writeFile(
      claudePath(),
      prefix + JSON.stringify({ mcpServers: { personalflow: PROXY }, a: 1 })
    );
  }

  it('a missing file is absent', async () => {
    expect(await removeHostEntry(input(), deps())).toEqual({
      status: 'absent',
      path: claudePath(),
    });
    expect(fs.mutated).toEqual([]);
  });

  it('keeps a UTF-8 BOM', async () => {
    await writeOurs('﻿');
    const result = await removeHostEntry(input(), deps());
    expect(result.status).toBe('removed');
    expect(await readFile(claudePath(), 'utf8')).toBe(
      '﻿{"mcpServers":{},"a":1}'
    );
  });

  it('refuses a symlinked config', async () => {
    await mkdir(join(root, 'appData', 'Claude'), { recursive: true });
    const target = join(root, 'real.json');
    await writeFile(
      target,
      JSON.stringify({ mcpServers: { personalflow: PROXY } })
    );
    await symlink(target, claudePath());
    expect(await removeHostEntry(input(), deps())).toEqual({
      status: 'failed',
      code: 'CONFIG_SYMLINK',
      retryable: true,
      path: claudePath(),
    });
    expect(fs.mutated).toEqual([]);
  });

  it('refuses a read-only config', async () => {
    await writeOurs();
    await chmod(claudePath(), 0o444);
    const result = await removeHostEntry(input(), deps());
    expect(result).toMatchObject({
      status: 'failed',
      code: 'CONFIG_READ_ONLY',
    });
    expect(fs.mutated).toEqual([]);
  });

  it('reports ENTRY_LOST_RESTART when the entry comes back after the rename', async () => {
    await writeOurs();
    const ours = await readFile(claudePath());
    fs = recordingFs({
      afterRename: async (path) => {
        await writeFile(path, ours);
      },
    });
    expect(await removeHostEntry(input(), deps())).toEqual({
      status: 'failed',
      code: 'ENTRY_LOST_RESTART',
      retryable: true,
      path: claudePath(),
    });
  });

  it('an unsupported layout is manual', async () => {
    await mkdir(join(root, 'home', '.codex'), { recursive: true });
    const text =
      'mcp_servers = { personalflow = { command = "x", args = ["/p/dist-mcp/mcp/server.js"] } }\n';
    await writeFile(codexPath(), text);
    expect(
      await removeHostEntry(
        { format: 'codex-toml', path: codexPath(), serverKey: 'personalflow' },
        deps()
      )
    ).toEqual({
      status: 'manual',
      reason: 'unsupported_layout',
      path: codexPath(),
    });
    expect(await readFile(codexPath(), 'utf8')).toBe(text);
  });

  it('a personalflow entry that is not ours is manual', async () => {
    await mkdir(join(root, 'appData', 'Claude'), { recursive: true });
    await writeFile(
      claudePath(),
      JSON.stringify({
        mcpServers: { personalflow: { command: 'npx', args: [] } },
      })
    );
    expect(await removeHostEntry(input(), deps())).toEqual({
      status: 'manual',
      reason: 'not_ours',
      path: claudePath(),
    });
  });

  it('names another proxy key left next to the removed entry', async () => {
    await mkdir(join(root, 'appData', 'Claude'), { recursive: true });
    await writeFile(
      claudePath(),
      JSON.stringify({ mcpServers: { personalflow: PROXY, plugin: PROXY } })
    );
    expect(await removeHostEntry(input(), deps())).toMatchObject({
      status: 'removed',
      other_key: 'plugin',
    });
  });
});

describe('removeCodexSkills', { timeout: HOST_FS_TEST_TIMEOUT_MS }, () => {
  const files = [
    { path: 'use-personalflow/SKILL.md', content: 's' },
    { path: 'use-personalflow/refs/tools.md', content: 't' },
  ];
  const deps = () => ({ fs, now: steppingClock() });

  it('refuses a symlinked pack folder and deletes nothing', async () => {
    const real = join(root, 'elsewhere');
    await mkdir(real, { recursive: true });
    await writeFile(join(real, 'SKILL.md'), 's');
    await mkdir(skillsRoot(), { recursive: true });
    await symlink(real, join(skillsRoot(), 'use-personalflow'));
    const result = await removeCodexSkills(
      { skillsRoot: skillsRoot(), files },
      deps()
    );
    expect(result).toMatchObject({ status: 'failed', code: 'CONFIG_SYMLINK' });
    expect(await readFile(join(real, 'SKILL.md'), 'utf8')).toBe('s');
    expect(fs.mutated).toEqual([]);
  });

  it('refuses a symlinked skill file', async () => {
    const real = join(root, 'real.md');
    await writeFile(real, 's');
    await mkdir(join(skillsRoot(), 'use-personalflow'), { recursive: true });
    await symlink(real, join(skillsRoot(), 'use-personalflow', 'SKILL.md'));
    const result = await removeCodexSkills(
      { skillsRoot: skillsRoot(), files },
      deps()
    );
    expect(result).toMatchObject({ status: 'failed', code: 'CONFIG_SYMLINK' });
    expect(await readFile(real, 'utf8')).toBe('s');
  });

  it('a read-only folder fails retryable', async () => {
    const folder = join(skillsRoot(), 'use-personalflow');
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'SKILL.md'), 's');
    await chmod(folder, 0o555);
    try {
      const result = await removeCodexSkills(
        { skillsRoot: skillsRoot(), files },
        deps()
      );
      expect(result).toMatchObject({
        status: 'failed',
        code: 'CONFIG_READ_ONLY',
        retryable: true,
      });
    } finally {
      await chmod(folder, 0o755);
    }
  });

  it('refuses a pack path that could escape the root', async () => {
    const result = await removeCodexSkills(
      { skillsRoot: skillsRoot(), files: [{ path: '../x', content: '' }] },
      deps()
    );
    expect(result).toMatchObject({ status: 'failed', code: 'WRITE_FAILED' });
    expect(fs.mutated).toEqual([]);
  });

  it('never removes the skills root itself', async () => {
    await mkdir(skillsRoot(), { recursive: true });
    const result = await removeCodexSkills(
      { skillsRoot: skillsRoot(), files },
      deps()
    );
    expect(result).toEqual({ status: 'absent', path: skillsRoot() });
    expect(await exists(skillsRoot())).toBe(true);
  });
});
