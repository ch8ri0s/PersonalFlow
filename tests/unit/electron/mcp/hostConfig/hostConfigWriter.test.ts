// SPDX-License-Identifier: EUPL-1.2
/**
 * The server step (Story 92.3): the I/O matrix on real `mkdtemp` folders.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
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
import { placeHostEntry } from '../../../../../src/electron/mcp/hostConfig/hostConfigWriter';
import type { HostConfigEntry } from '../../../../../src/electron/mcp/assistantHostTable';
import { recordingFs, steppingClock, tempDir } from './recordingFs';

const ENTRY: HostConfigEntry = {
  command: '/Applications/PersonalFLOW.app/Contents/MacOS/PersonalFLOW',
  args: [
    '/A/dist-mcp/mcp/server.js',
    '--host',
    'codex-cli',
    '--profile',
    'full',
  ],
  env: { ELECTRON_RUN_AS_NODE: '1' },
};

let root: string;
beforeEach(async () => {
  root = await tempDir('writer');
});
afterEach(async () => {
  await chmod(root, 0o700).catch(() => undefined);
  await rm(root, { recursive: true, force: true });
});

function place(
  format: 'claude-json' | 'codex-toml',
  path: string,
  fs = recordingFs(),
  entry: HostConfigEntry = ENTRY
) {
  return placeHostEntry(
    { format, path, serverKey: 'personalflow', entry },
    { fs, now: steppingClock() }
  );
}

async function backupsOf(path: string): Promise<string[]> {
  const dir = join(path, '..');
  const name = path.slice(dir.length + 1);
  return (await readdir(dir))
    .filter((n) => n.startsWith(`${name}.personalflow-backup-`))
    .sort();
}

// Real tmpdir file I/O: under load on the shared self-hosted runners these
// exceeded the 5 s default (PR #1220, after #1210 covered the sibling files).
const HOST_FS_TEST_TIMEOUT_MS = 20_000;

describe('placeHostEntry', { timeout: HOST_FS_TEST_TIMEOUT_MS }, () => {
  it('creates the folder and file with only the entry (fresh), mode 0600', async () => {
    const path = join(root, '.codex', 'config.toml');
    const fs = recordingFs();
    const result = await place('codex-toml', path, fs);
    expect(result).toEqual({ status: 'registered', path, backup_path: null });
    expect(await readFile(path, 'utf8')).toContain(
      '[mcp_servers.personalflow]'
    );
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(fs.mutated.every((p) => p.startsWith(root))).toBe(true);
    expect(await readdir(join(root, '.codex'))).toEqual(['config.toml']);
  });

  it('merges into JSON, keeps the rest byte-identical and backs the original up with its mode', async () => {
    const path = join(root, 'Claude', 'claude_desktop_config.json');
    await mkdir(join(root, 'Claude'));
    const original =
      '{\n  "mcpServers": {\n    "fs": { "command": "npx" }\n  },\n  "x": 1\n}\n';
    await writeFile(path, original, { mode: 0o640 });
    await chmod(path, 0o640);
    const result = await place('claude-json', path);
    expect(result.status).toBe('registered');
    const text = await readFile(path, 'utf8');
    expect(
      text.startsWith(
        '{\n  "mcpServers": {\n    "fs": { "command": "npx" },\n    "personalflow": {'
      )
    ).toBe(true);
    expect(text.endsWith('\n  },\n  "x": 1\n}\n')).toBe(true);
    expect((await stat(path)).mode & 0o777).toBe(0o640);
    const [backup] = await backupsOf(path);
    expect(backup).toMatch(
      /^claude_desktop_config\.json\.personalflow-backup-\d{8}T\d{9}Z$/
    );
    expect(await readFile(join(root, 'Claude', backup), 'utf8')).toBe(original);
    expect((await stat(join(root, 'Claude', backup))).mode & 0o777).toBe(0o640);
    if (result.status === 'registered')
      expect(result.backup_path).toBe(join(root, 'Claude', backup));
  });

  it('is up_to_date on a second run: no write, no backup', async () => {
    const path = join(root, 'config.toml');
    await writeFile(path, '# mine\nmodel = "o4"\n');
    await place('codex-toml', path);
    const after = await readFile(path, 'utf8');
    const backups = await backupsOf(path);
    const fs = recordingFs();
    expect(await place('codex-toml', path, fs)).toEqual({
      status: 'up_to_date',
      path,
    });
    expect(fs.mutated).toEqual([]);
    expect(await readFile(path, 'utf8')).toBe(after);
    expect(await backupsOf(path)).toEqual(backups);
  });

  it('replaces a stale entry and keeps only the newest 3 backups of that pattern', async () => {
    const path = join(root, 'config.toml');
    await writeFile(
      path,
      '[mcp_servers.personalflow]\ncommand = "node"\nargs = ["v0"]\n'
    );
    const unrelated = join(root, 'config.toml.bak');
    await writeFile(unrelated, 'keep me');
    const fs = recordingFs();
    const clock = steppingClock();
    for (let i = 1; i <= 5; i++) {
      const entry = { ...ENTRY, args: [...ENTRY.args, `v${i}`] };
      const result = await placeHostEntry(
        { format: 'codex-toml', path, serverKey: 'personalflow', entry },
        { fs, now: clock }
      );
      expect(result.status).toBe('registered');
    }
    const backups = await backupsOf(path);
    expect(backups).toHaveLength(3);
    // The newest backup holds the v4 entry (the file before the 5th write).
    expect(await readFile(join(root, backups[2]), 'utf8')).toContain('"v4"');
    expect(await readFile(join(root, backups[0]), 'utf8')).toContain('"v2"');
    expect(await readFile(unrelated, 'utf8')).toBe('keep me');
  });

  it('reports a .mcpb / plugin entry under another key and writes nothing', async () => {
    const path = join(root, 'claude.json');
    const original = JSON.stringify({
      mcpServers: {
        'personalflow-x': { command: 'x', args: ['/B/dist-mcp/mcp/server.js'] },
      },
    });
    await writeFile(path, original);
    const fs = recordingFs();
    expect(await place('claude-json', path, fs)).toEqual({
      status: 'already_present',
      path,
      existing_key: 'personalflow-x',
    });
    expect(fs.mutated).toEqual([]);
    expect(await readFile(path, 'utf8')).toBe(original);
  });

  it.each([
    ['claude-json', '{"mcpServers": '],
    ['codex-toml', '[mcp_servers\ncommand = 1'],
  ] as const)(
    'refuses a malformed %s file, retryable, file untouched',
    async (format, original) => {
      const path = join(root, 'cfg');
      await writeFile(path, original);
      const fs = recordingFs();
      expect(await place(format, path, fs)).toEqual({
        status: 'failed',
        code: 'CONFIG_MALFORMED',
        retryable: true,
        path,
      });
      expect(fs.mutated).toEqual([]);
      expect(await readFile(path, 'utf8')).toBe(original);
    }
  );

  it('refuses an unsupported TOML layout distinctly', async () => {
    const path = join(root, 'config.toml');
    await writeFile(
      path,
      '[mcp_servers]\npersonalflow = { command = "node" }\n'
    );
    expect(await place('codex-toml', path)).toMatchObject({
      status: 'failed',
      code: 'CONFIG_UNSUPPORTED_LAYOUT',
      retryable: true,
    });
  });

  it('refuses a symlinked config and never follows it', async () => {
    const target = join(root, 'real.json');
    await writeFile(target, '{}');
    const path = join(root, 'claude.json');
    await symlink(target, path);
    const fs = recordingFs();
    expect(await place('claude-json', path, fs)).toEqual({
      status: 'failed',
      code: 'CONFIG_SYMLINK',
      retryable: true,
      path,
    });
    expect(fs.mutated).toEqual([]);
    expect(await readFile(target, 'utf8')).toBe('{}');
  });

  it('refuses a config without write bits', async () => {
    const path = join(root, 'claude.json');
    await writeFile(path, '{}');
    await chmod(path, 0o444);
    const fs = recordingFs();
    expect(await place('claude-json', path, fs)).toMatchObject({
      status: 'failed',
      code: 'CONFIG_READ_ONLY',
      retryable: true,
      path,
    });
    expect(fs.mutated).toEqual([]);
  });

  it.each(['EACCES', 'EPERM'])(
    'maps a rename %s to CONFIG_READ_ONLY and leaves no temp file',
    async (code) => {
      const path = join(root, 'claude.json');
      await writeFile(path, '{}');
      const fs = recordingFs({
        rename: () => Promise.reject(Object.assign(new Error(code), { code })),
      });
      expect(await place('claude-json', path, fs)).toMatchObject({
        status: 'failed',
        code: 'CONFIG_READ_ONLY',
        retryable: true,
      });
      expect(await readFile(path, 'utf8')).toBe('{}');
      expect(
        (await readdir(root)).filter((n) => n.includes('personalflow-tmp'))
      ).toEqual([]);
    }
  );

  it('reports ENTRY_LOST_RESTART once when the assistant rewrites the file after the rename', async () => {
    const path = join(root, 'claude.json');
    await writeFile(path, '{}');
    let rewrites = 0;
    const fs = recordingFs({
      afterRename: async (p) => {
        rewrites++;
        await writeFile(p, '{"mcpServers": {}}');
      },
    });
    expect(await place('claude-json', path, fs)).toEqual({
      status: 'failed',
      code: 'ENTRY_LOST_RESTART',
      retryable: true,
      path,
    });
    expect(rewrites).toBe(1);
  });
  it('gives up when the file changes between the read and the rename', async () => {
    const path = join(root, 'claude.json');
    await writeFile(path, '{}');
    const fs = recordingFs({
      beforeRename: async (p) => {
        await writeFile(p, '{"preferences": {"theme": "dark"}}');
      },
    });
    expect(await place('claude-json', path, fs)).toEqual({
      status: 'failed',
      code: 'ENTRY_LOST_RESTART',
      retryable: true,
      path,
    });
    // The assistant's own save survives; no temp file is left.
    expect(await readFile(path, 'utf8')).toBe(
      '{"preferences": {"theme": "dark"}}'
    );
    expect(
      (await readdir(root)).filter((n) => n.includes('personalflow-tmp'))
    ).toEqual([]);
  });

  it('keeps a UTF-8 BOM in place', async () => {
    const path = join(root, 'claude.json');
    await writeFile(path, '\uFEFF{\n  "a": 1\n}\n');
    expect(await place('claude-json', path)).toMatchObject({
      status: 'registered',
    });
    const written = await readFile(path, 'utf8');
    expect(written.startsWith('\uFEFF{\n  "a": 1,\n  "mcpServers"')).toBe(true);
    expect(await place('claude-json', path)).toEqual({
      status: 'up_to_date',
      path,
    });
  });

  it('refuses a file that is not UTF-8 rather than rewriting its bytes', async () => {
    const path = join(root, 'config.toml');
    const original = Buffer.from('# caf\xe9\n[other]\nx = 1\n', 'latin1');
    await writeFile(path, original);
    const fs = recordingFs();
    expect(await place('codex-toml', path, fs)).toMatchObject({
      status: 'failed',
      code: 'CONFIG_MALFORMED',
      retryable: true,
    });
    expect(fs.mutated).toEqual([]);
    expect((await readFile(path)).equals(original)).toBe(true);
  });
});
