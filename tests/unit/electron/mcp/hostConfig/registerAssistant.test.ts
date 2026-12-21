// SPDX-License-Identifier: EUPL-1.2
/**
 * The registration glue (Story 92.3): host table → server step → skills
 * step, with home, appData and Downloads injected as `mkdtemp` folders.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockApp = vi.hoisted(() => ({
  isPackaged: false,
  getAppPath: vi.fn(() => '/repo'),
}));
vi.mock('electron', () => ({ app: mockApp }));

// 92.2's Skill Pack, stubbed with its published API so this glue test does
// not depend on the pack's content (pinned by 92.2's own snapshot).
vi.mock('../../../../../src/mcp/skill/skillPack', () => ({
  SKILL_PACK_FILE_NAME: 'use-personalflow.zip',
  renderSkillPackFiles: (markdown: string) => [
    { path: 'use-personalflow/SKILL.md', content: markdown },
  ],
  renderSkillPackZip: (files: { content: string }[]) =>
    Buffer.from(`ZIP:${files.map((f) => f.content.length).join(',')}`),
}));

import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  codexSkillsRoot,
  registerAssistant,
} from '../../../../../src/electron/mcp/hostConfig/registerAssistant';
import { SKILL_MD } from '../../../../../src/mcp/skill/skillContent';
import {
  recordingFs,
  steppingClock,
  tempDir,
  type RecordingFs,
} from './recordingFs';

let root: string;
let fs: RecordingFs;
const realExecPath = process.execPath;

function env(platform: NodeJS.Platform = 'darwin') {
  return {
    platform,
    homeDir: join(root, 'home'),
    appDataDir: join(root, 'appData'),
    downloadsDir: join(root, 'Downloads'),
    fs,
    now: steppingClock(),
  };
}

function expectOnlyTempWrites() {
  expect(fs.mutated.length).toBeGreaterThan(0);
  expect(fs.mutated.every((p) => p.startsWith(root))).toBe(true);
}

beforeEach(async () => {
  root = await tempDir('glue');
  fs = recordingFs();
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
  Object.defineProperty(process, 'execPath', {
    value: realExecPath,
    configurable: true,
    writable: true,
  });
  mockApp.isPackaged = false;
  mockApp.getAppPath.mockReturnValue('/repo');
});

// Real tmpdir file I/O plus first-use dynamic imports: under load on the shared
// self-hosted runners these exceeded the 5 s default (seen on PRs #1194, #1201).
const HOST_FS_TEST_TIMEOUT_MS = 20_000;

describe('registerAssistant', { timeout: HOST_FS_TEST_TIMEOUT_MS }, () => {
  it('ChatGPT desktop / Codex: config.toml entry plus skills copied, restart required', async () => {
    const result = await registerAssistant('codex-cli', env());
    const configPath = join(root, 'home', '.codex', 'config.toml');
    expect(result).toEqual({
      host_id: 'codex-cli',
      server: { status: 'registered', path: configPath, backup_path: null },
      skills: {
        status: 'installed',
        path: codexSkillsRoot(join(root, 'home')),
      },
      restart_required: true,
    });
    expect(await readFile(configPath, 'utf8')).toContain(
      '"--host", "codex-cli"'
    );
    expect(
      await readFile(
        join(root, 'home', '.agents', 'skills', 'use-personalflow', 'SKILL.md'),
        'utf8'
      )
    ).toBe(SKILL_MD);
    expectOnlyTempWrites();

    fs = recordingFs();
    const again = await registerAssistant('codex-cli', env());
    expect(again.server.status).toBe('up_to_date');
    expect(again.skills.status).toBe('up_to_date');
    expect(again.restart_required).toBe(false);
    expect(fs.mutated).toEqual([]);
  });

  it('requires a restart when only a Codex skill file changed', async () => {
    await registerAssistant('codex-cli', env());
    const skillFile = join(
      root,
      'home',
      '.agents',
      'skills',
      'use-personalflow',
      'SKILL.md'
    );
    await writeFile(skillFile, '# an older skill\n');
    const result = await registerAssistant('codex-cli', env());
    expect(result.server.status).toBe('up_to_date');
    expect(result.skills.status).toBe('installed');
    expect(result.restart_required).toBe(true);
    expect(await readFile(skillFile, 'utf8')).toBe(SKILL_MD);
  });

  it('Claude Desktop: JSON entry plus the ZIP in Downloads (one step left)', async () => {
    const result = await registerAssistant('claude-desktop', env());
    const configPath = join(
      root,
      'appData',
      'Claude',
      'claude_desktop_config.json'
    );
    const zipPath = join(root, 'Downloads', 'use-personalflow.zip');
    expect(result).toEqual({
      host_id: 'claude-desktop',
      server: { status: 'registered', path: configPath, backup_path: null },
      skills: { status: 'one_step_left', path: zipPath },
      restart_required: true,
    });
    const config = JSON.parse(await readFile(configPath, 'utf8'));
    expect(config.mcpServers.personalflow.args).toContain('claude-desktop');
    expect(await readFile(zipPath, 'utf8')).toMatch(/^ZIP:/);
    expectOnlyTempWrites();

    const again = await registerAssistant('claude-desktop', env());
    expect(again.server.status).toBe('up_to_date');
    expect(again.skills).toEqual({ status: 'one_step_left', path: zipPath });
    expect(again.restart_required).toBe(false);
  });

  it('places the skills when the entry is already present under another key', async () => {
    const configDir = join(root, 'appData', 'Claude');
    await mkdir(configDir, { recursive: true });
    await writeFile(
      join(configDir, 'claude_desktop_config.json'),
      JSON.stringify({
        mcpServers: {
          'personalflow-x': {
            command: 'x',
            args: ['/p/dist-mcp/mcp/server.js'],
          },
        },
      })
    );
    const result = await registerAssistant('claude-desktop', env());
    expect(result.server).toMatchObject({
      status: 'already_present',
      existing_key: 'personalflow-x',
    });
    expect(result.skills.status).toBe('one_step_left');
    expect(result.restart_required).toBe(false);
  });

  it('skips the skills when the server step fails', async () => {
    const configDir = join(root, 'home', '.codex');
    await mkdir(configDir, { recursive: true });
    await writeFile(join(configDir, 'config.toml'), '[broken');
    const result = await registerAssistant('codex-cli', env());
    expect(result.server).toMatchObject({
      status: 'failed',
      code: 'CONFIG_MALFORMED',
      retryable: true,
    });
    expect(result.skills).toEqual({ status: 'skipped' });
    expect(result.restart_required).toBe(false);
    expect(await readdir(join(root, 'home'))).toEqual(['.codex']);
  });

  it('refuses a platform the table does not document, not retryable', async () => {
    const result = await registerAssistant('codex-cli', env('linux'));
    expect(result).toEqual({
      host_id: 'codex-cli',
      server: {
        status: 'failed',
        code: 'UNSUPPORTED_PLATFORM',
        retryable: false,
        path: null,
      },
      skills: { status: 'skipped' },
      restart_required: false,
    });
    expect(fs.mutated).toEqual([]);
  });

  it('refuses a translocated launch path, not retryable', async () => {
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
    const result = await registerAssistant('claude-desktop', env());
    expect(result.server).toEqual({
      status: 'failed',
      code: 'LAUNCH_REFUSED',
      retryable: false,
      path: join(root, 'appData', 'Claude', 'claude_desktop_config.json'),
      refusal: 'translocated',
    });
    expect(result.skills).toEqual({ status: 'skipped' });
    expect(fs.mutated).toEqual([]);
  });
});
