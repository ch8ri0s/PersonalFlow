// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.9 — the launch repair job: enabled hosts get a stale entry
 * rewritten (one notice), revoked hosts get their entry removed, pending /
 * none / unreadable hosts get nothing; unpackaged and E2E runs touch no
 * file; a revoke queued around the repair never brings the entry back; the
 * outcomes reach the store, then the broadcast; nothing ever throws.
 * After an entry that is ours, Codex's copied skill is refreshed (never
 * added) and Claude Desktop's uploaded skill is checked against the one
 * last handed over. Real writer modules on `mkdtemp` folders.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockApp = vi.hoisted(() => ({
  isPackaged: false,
  getAppPath: vi.fn(() => '/repo'),
  getLocale: () => 'en-US',
}));
vi.mock('electron', () => ({ app: mockApp }));
vi.mock('../../../../../src/electron/serviceManager', () => ({
  getElectronServices: () => null,
}));
vi.mock(
  '../../../../../src/electron/main/agentDispatcher/agentHostGrantsBroadcast',
  () => ({ broadcastAgentHostGrantsChanged: vi.fn() })
);
vi.mock('../../../../../src/mcp/skill/skillPack', () => ({
  SKILL_PACK_FILE_NAME: 'use-personalflow.zip',
  renderSkillPackFiles: (markdown: string) => [
    { path: 'use-personalflow/SKILL.md', content: markdown },
  ],
  renderSkillPackZip: () => Buffer.from('ZIP'),
}));
vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  chmod,
  mkdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  startAssistantRepair,
  type AssistantRepairWriter,
  type StartAssistantRepairOptions,
} from '../../../../../src/electron/main/assistantRepair/startAssistantRepair';
import { repairAssistantEntry } from '../../../../../src/electron/mcp/hostConfig/repairAssistantEntry';
import { unregisterAssistant } from '../../../../../src/electron/mcp/hostConfig/unregisterAssistant';
import {
  currentSkillFingerprint,
  refreshAssistantSkills,
} from '../../../../../src/electron/mcp/hostConfig/assistantSkills';
import { SKILL_MD } from '../../../../../src/mcp/skill/skillContent';
import { runForHost } from '../../../../../src/electron/mcp/hostConfig/hostWriteQueue';
import {
  listAssistantRepairOutcomes,
  resetAssistantRepairStore,
} from '../../../../../src/electron/mcp/hostConfig/assistantRepairStore';
import { logger } from '../../../../../src/utils/logger';
import {
  recordingFs,
  steppingClock,
  tempDir,
  type RecordingFs,
} from '../../mcp/hostConfig/recordingFs';

type State = 'none' | 'pending' | 'enabled' | 'revoked';

let root: string;
let fs: RecordingFs;
let states: Record<string, State | Error>;

const OLD_SERVER = '/Old/PersonalFLOW.app/dist-mcp/mcp/server.js';
const claudePath = () =>
  join(root, 'appData', 'Claude', 'claude_desktop_config.json');
const codexPath = () => join(root, 'home', '.codex', 'config.toml');
const STALE_CODEX = `model = "o3"\n\n[mcp_servers.personalflow]\ncommand = "/gone"\nargs = ["${OLD_SERVER}", "--host", "codex-cli"]\n`;
const STALE_CLAUDE = JSON.stringify(
  { mcpServers: { personalflow: { command: '/gone', args: [OLD_SERVER] } } },
  null,
  2
);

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

async function put(path: string, text: string) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
}

const grantService = {
  loadState: vi.fn(async (hostId: string) => {
    const state = states[hostId] ?? 'none';
    if (state instanceof Error) throw state;
    return { state };
  }),
};
const realWriter: AssistantRepairWriter = {
  repairAssistantEntry,
  unregisterAssistant,
  refreshAssistantSkills,
  currentSkillFingerprint,
};
const codexSkillPath = () =>
  join(root, 'home', '.agents', 'skills', 'use-personalflow', 'SKILL.md');
/** Settings whose delivered-skill read answers `answer` (an Error throws). */
function skillSettings(answer: unknown) {
  return {
    getSetting: vi.fn(async () => {
      if (answer instanceof Error) throw answer;
      return answer;
    }),
    setSetting: vi.fn(),
  };
}

function options(
  overrides: Partial<StartAssistantRepairOptions> = {}
): StartAssistantRepairOptions & {
  notify: ReturnType<typeof vi.fn>;
  broadcast: ReturnType<typeof vi.fn>;
  loadWriter: ReturnType<typeof vi.fn>;
} {
  return {
    resolveEnv: env,
    notify: vi.fn(),
    broadcast: vi.fn(),
    isPackaged: () => true,
    isTesting: () => false,
    getGrantService: () => grantService,
    loadWriter: vi.fn(async () => realWriter),
    ...overrides,
  } as never;
}

beforeEach(async () => {
  vi.clearAllMocks();
  resetAssistantRepairStore();
  root = await tempDir('launch');
  fs = recordingFs();
  states = {};
});
afterEach(async () => {
  await chmod(root, 0o700).catch(() => undefined);
  await rm(root, { recursive: true, force: true });
});

// Real tmpdir file I/O plus first-use dynamic imports: under load on the shared
// self-hosted runners these exceeded the 5 s default (seen on PRs #1194, #1201).
const HOST_FS_TEST_TIMEOUT_MS = 20_000;

describe('startAssistantRepair', { timeout: HOST_FS_TEST_TIMEOUT_MS }, () => {
  it('unpackaged: no grant read, no writer, no file', async () => {
    states = { 'codex-cli': 'enabled' };
    await put(codexPath(), STALE_CODEX);
    const opts = options({ isPackaged: () => false });
    expect(await startAssistantRepair(opts)).toEqual({
      status: 'not_run',
      reason: 'unpackaged',
    });
    expect(grantService.loadState).not.toHaveBeenCalled();
    expect(opts.loadWriter).not.toHaveBeenCalled();
    expect(fs.mutated).toEqual([]);
    expect(opts.broadcast).not.toHaveBeenCalled();
  });

  it('E2E (TESTING=true): no file either', async () => {
    const opts = options({ isTesting: () => true });
    expect(await startAssistantRepair(opts)).toEqual({
      status: 'not_run',
      reason: 'testing',
    });
    expect(opts.loadWriter).not.toHaveBeenCalled();
  });

  it('enabled + stale: rewrites the entry, one notice, outcome stored, broadcast after', async () => {
    states = { 'codex-cli': 'enabled', 'claude-desktop': 'pending' };
    await put(codexPath(), STALE_CODEX);
    await put(claudePath(), STALE_CLAUDE);
    const opts = options();
    let storeAtBroadcast: unknown = null;
    opts.broadcast.mockImplementation(() => {
      storeAtBroadcast = listAssistantRepairOutcomes();
    });
    expect(await startAssistantRepair(opts)).toEqual({
      status: 'ran',
      hosts: { 'claude-desktop': 'nothing', 'codex-cli': 'repaired' },
    });
    // The store is filled before the broadcast.
    expect(storeAtBroadcast).toEqual([
      { host_id: 'codex-cli', status: 'repaired' },
    ]);
    expect(await readFile(codexPath(), 'utf8')).not.toContain('/gone');
    expect(opts.notify).toHaveBeenCalledTimes(1);
    expect(opts.notify).toHaveBeenCalledWith('codex-cli');
    expect(opts.broadcast).toHaveBeenCalledTimes(1);
    // Pending: untouched.
    expect(await readFile(claudePath(), 'utf8')).toBe(STALE_CLAUDE);
  });

  it('production default: `links` only builds the notice; one show for the repaired host, a click opens AI Agent Access', async () => {
    states = { 'codex-cli': 'enabled' };
    await put(codexPath(), STALE_CODEX);
    const shown: { opts: { body: string }; click?: () => void }[] = [];
    class FakeNotification {
      static isSupported = () => true;
      private readonly record: { opts: { body: string }; click?: () => void };
      constructor(opts: { title: string; body: string }) {
        this.record = { opts };
      }
      on(event: string, listener: () => void) {
        if (event === 'click') this.record.click = listener;
        return this;
      }
      show() {
        shown.push(this.record);
      }
    }
    const links = { openAgentAccess: vi.fn() };
    const opts = options({
      hostIds: ['codex-cli'],
      links,
      notification: FakeNotification,
    });
    delete (opts as { notify?: unknown }).notify;
    await startAssistantRepair(opts);
    expect(shown).toHaveLength(1);
    expect(shown[0].opts.body).toContain('ChatGPT desktop and Codex');
    shown[0].click?.();
    expect(links.openAgentAccess).toHaveBeenCalledTimes(1);
  });

  it('enabled + current (or absent): no write, no notice, no outcome', async () => {
    states = { 'codex-cli': 'enabled', 'claude-desktop': 'enabled' };
    await startAssistantRepair(options());
    fs = recordingFs();
    await put(codexPath(), STALE_CODEX);
    await startAssistantRepair(options());
    fs = recordingFs();
    const opts = options();
    expect(await startAssistantRepair(opts)).toEqual({
      status: 'ran',
      hosts: { 'claude-desktop': 'absent', 'codex-cli': 'current' },
    });
    expect(opts.notify).not.toHaveBeenCalled();
    expect(fs.mutated).toEqual([]);
    expect(listAssistantRepairOutcomes()).toEqual([]);
  });

  it('enabled Codex: refreshes the skill copy it placed, with one notice for the entry only', async () => {
    states = { 'codex-cli': 'enabled' };
    await put(codexPath(), STALE_CODEX);
    const older =
      '---\nname: use-personalflow\nmetadata:\n  version: 0.9.0\n---\nOld\n';
    await put(codexSkillPath(), older);
    const opts = options({ hostIds: ['codex-cli'] });
    await startAssistantRepair(opts);
    expect(await readFile(codexSkillPath(), 'utf8')).toBe(SKILL_MD);
    expect(opts.notify).toHaveBeenCalledTimes(1);
    expect(listAssistantRepairOutcomes()).toEqual([
      { host_id: 'codex-cli', status: 'repaired' },
    ]);
    expect(logger.info).toHaveBeenCalledWith(
      'Assistant launch repair: skills checked',
      { host_id: 'codex-cli', result: 'refreshed' }
    );
  });

  it('enabled Codex, skill refresh refused: logged with its code, the entry outcome stands', async () => {
    states = { 'codex-cli': 'enabled' };
    await put(codexPath(), STALE_CODEX);
    const elsewhere = join(root, 'elsewhere.md');
    const older =
      '---\nname: use-personalflow\nmetadata:\n  version: 0.9.0\n---\nOld\n';
    await put(elsewhere, older);
    await mkdir(dirname(codexSkillPath()), { recursive: true });
    await symlink(elsewhere, codexSkillPath());
    await startAssistantRepair(options({ hostIds: ['codex-cli'] }));
    expect(await readFile(elsewhere, 'utf8')).toBe(older);
    expect(listAssistantRepairOutcomes()).toEqual([
      { host_id: 'codex-cli', status: 'repaired' },
    ]);
    expect(logger.warn).toHaveBeenCalledWith(
      'Assistant launch repair: skills not refreshed',
      { host_id: 'codex-cli', code: 'CONFIG_SYMLINK' }
    );
    expect(logger.info).not.toHaveBeenCalledWith(
      'Assistant launch repair: skills checked',
      expect.anything()
    );
  });

  it('enabled Codex without its skill copy: adds nothing', async () => {
    states = { 'codex-cli': 'enabled' };
    await put(codexPath(), STALE_CODEX);
    await startAssistantRepair(options({ hostIds: ['codex-cli'] }));
    await expect(readFile(codexSkillPath(), 'utf8')).rejects.toThrow();
    expect(logger.info).toHaveBeenCalledWith(
      'Assistant launch repair: skills checked',
      { host_id: 'codex-cli', result: 'absent' }
    );
  });

  it.each([
    ['none recorded', { success: true, data: null }, true],
    ['an older skill', { success: true, data: 'older' }, true],
    ['the current skill', 'current', false],
  ])(
    'enabled Claude Desktop, %s handed over: skill_outdated is %s',
    async (_label, answer, outdated) => {
      states = { 'claude-desktop': 'enabled' };
      await put(claudePath(), STALE_CLAUDE);
      const settings = skillSettings(
        answer === 'current'
          ? { success: true, data: currentSkillFingerprint() }
          : answer
      );
      await startAssistantRepair(
        options({
          hostIds: ['claude-desktop'],
          getSkillSettings: () => settings as never,
        })
      );
      expect(settings.getSetting).toHaveBeenCalledWith(
        'assistant_skill_delivered.claude-desktop'
      );
      expect(listAssistantRepairOutcomes()).toEqual([
        { host_id: 'claude-desktop', status: 'repaired' },
        ...(outdated
          ? [{ host_id: 'claude-desktop', status: 'skill_outdated' }]
          : []),
      ]);
      // The uploaded skill is never written: the Downloads folder is untouched.
      expect(
        fs.mutated.some((path) => path.startsWith(join(root, 'Downloads')))
      ).toBe(false);
    }
  );

  it('Claude Desktop: an unreadable record or no settings flags nothing', async () => {
    states = { 'claude-desktop': 'enabled' };
    await put(claudePath(), STALE_CLAUDE);
    await startAssistantRepair(
      options({
        hostIds: ['claude-desktop'],
        getSkillSettings: () => skillSettings(new Error('io')) as never,
      })
    );
    expect(listAssistantRepairOutcomes()).toEqual([
      { host_id: 'claude-desktop', status: 'repaired' },
    ]);
    // The entry is current now; no settings at all still flags nothing.
    await startAssistantRepair(
      options({ hostIds: ['claude-desktop'], getSkillSettings: () => null })
    );
    expect(listAssistantRepairOutcomes()).toEqual([]);
    expect(logger.warn).toHaveBeenCalledWith(
      'Assistant launch repair: delivered skill unknown',
      { host_id: 'claude-desktop' }
    );
  });

  it('Claude Desktop without our entry: its skill is not checked', async () => {
    states = { 'claude-desktop': 'enabled' };
    const settings = skillSettings({ success: true, data: null });
    await startAssistantRepair(
      options({
        hostIds: ['claude-desktop'],
        getSkillSettings: () => settings as never,
      })
    );
    expect(settings.getSetting).not.toHaveBeenCalled();
    expect(listAssistantRepairOutcomes()).toEqual([]);
  });

  it('a skills step that throws is logged and the entry outcome stands', async () => {
    states = { 'codex-cli': 'enabled' };
    await put(codexPath(), STALE_CODEX);
    const writer = {
      ...realWriter,
      refreshAssistantSkills: vi.fn(async () => {
        throw new TypeError('boom');
      }),
    };
    const opts = options({
      hostIds: ['codex-cli'],
      loadWriter: vi.fn(async () => writer),
    });
    expect(await startAssistantRepair(opts)).toEqual({
      status: 'ran',
      hosts: { 'codex-cli': 'repaired' },
    });
    expect(logger.warn).toHaveBeenCalledWith(
      'Assistant launch repair: skills not checked',
      { host_id: 'codex-cli', error: 'TypeError' }
    );
  });

  it('enabled + malformed: repair_failed with code and path; the log has the code, never the path', async () => {
    states = { 'claude-desktop': 'enabled' };
    await put(claudePath(), '{ nope');
    const opts = options({ hostIds: ['claude-desktop'] });
    await startAssistantRepair(opts);
    expect(listAssistantRepairOutcomes()).toEqual([
      {
        host_id: 'claude-desktop',
        status: 'repair_failed',
        code: 'CONFIG_MALFORMED',
        path: claudePath(),
      },
    ]);
    expect(opts.notify).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      'Assistant launch repair: entry not repaired',
      { host_id: 'claude-desktop', code: 'CONFIG_MALFORMED' }
    );
    const logged = JSON.stringify(vi.mocked(logger.warn).mock.calls);
    expect(logged).not.toContain(root);
  });

  it('revoked + entry present: removed; nothing stored', async () => {
    states = { 'claude-desktop': 'revoked' };
    await put(claudePath(), STALE_CLAUDE);
    const opts = options({ hostIds: ['claude-desktop'] });
    expect(await startAssistantRepair(opts)).toEqual({
      status: 'ran',
      hosts: { 'claude-desktop': 'removal_done' },
    });
    expect(JSON.parse(await readFile(claudePath(), 'utf8'))).toEqual({
      mcpServers: {},
    });
    expect(opts.notify).not.toHaveBeenCalled();
    expect(listAssistantRepairOutcomes()).toEqual([]);
  });

  it('revoked + removal fails: the leftover is stored for Settings', async () => {
    states = { 'codex-cli': 'revoked' };
    await put(codexPath(), STALE_CODEX);
    await chmod(codexPath(), 0o444);
    await startAssistantRepair(options({ hostIds: ['codex-cli'] }));
    const [outcome] = listAssistantRepairOutcomes();
    expect(outcome).toMatchObject({
      host_id: 'codex-cli',
      status: 'removal_failed',
      removal: { server: { status: 'failed', code: 'CONFIG_READ_ONLY' } },
    });
    expect(await readFile(codexPath(), 'utf8')).toBe(STALE_CODEX);
  });

  it('pending and none: nothing, the writer is not even loaded', async () => {
    states = { 'claude-desktop': 'pending', 'codex-cli': 'none' };
    await put(codexPath(), STALE_CODEX);
    const opts = options();
    expect(await startAssistantRepair(opts)).toEqual({
      status: 'ran',
      hosts: { 'claude-desktop': 'nothing', 'codex-cli': 'nothing' },
    });
    expect(opts.loadWriter).not.toHaveBeenCalled();
    expect(await readFile(codexPath(), 'utf8')).toBe(STALE_CODEX);
  });

  it('an unreadable state or no grant service: nothing in either direction, warn', async () => {
    states = { 'codex-cli': new Error('db closed') };
    await put(codexPath(), STALE_CODEX);
    let opts = options({ hostIds: ['codex-cli'] });
    expect(await startAssistantRepair(opts)).toEqual({
      status: 'ran',
      hosts: { 'codex-cli': 'unreadable' },
    });
    expect(opts.loadWriter).not.toHaveBeenCalled();
    opts = options({ hostIds: ['codex-cli'], getGrantService: () => null });
    expect((await startAssistantRepair(opts)).status).toBe('ran');
    expect(opts.loadWriter).not.toHaveBeenCalled();
    expect(fs.mutated).toEqual([]);
    expect(logger.warn).toHaveBeenCalledWith(
      'Assistant launch repair: grant unreadable',
      expect.objectContaining({ host_id: 'codex-cli' })
    );
  });

  it('a revoke queued behind the repair removes the entry: it is never back', async () => {
    states = { 'codex-cli': 'enabled' };
    await put(codexPath(), STALE_CODEX);
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const gate = runForHost('codex-cli', () => held);
    const job = startAssistantRepair(options({ hostIds: ['codex-cli'] }));
    const revoke = runForHost('codex-cli', async () => {
      states['codex-cli'] = 'revoked';
      return unregisterAssistant('codex-cli', env());
    });
    release();
    await gate;
    expect((await job).status).toBe('ran');
    expect((await revoke).server.status).toBe('removed');
    expect(await readFile(codexPath(), 'utf8')).not.toContain(
      'mcp_servers.personalflow'
    );
  });

  it('a revoke queued before the repair: the repair reads revoked and places nothing', async () => {
    states = { 'codex-cli': 'enabled' };
    await put(codexPath(), STALE_CODEX);
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const gate = runForHost('codex-cli', () => held);
    const revoke = runForHost('codex-cli', async () => {
      states['codex-cli'] = 'revoked';
      return unregisterAssistant('codex-cli', env());
    });
    const job = startAssistantRepair(options({ hostIds: ['codex-cli'] }));
    release();
    await gate;
    expect((await revoke).server.status).toBe('removed');
    expect(await job).toEqual({
      status: 'ran',
      hosts: { 'codex-cli': 'removal_done' },
    });
    expect(await readFile(codexPath(), 'utf8')).not.toContain(
      'mcp_servers.personalflow'
    );
  });

  it('never throws: a writer that fails to load still broadcasts and resolves', async () => {
    states = { 'codex-cli': 'enabled' };
    const opts = options({
      hostIds: ['codex-cli'],
      loadWriter: vi.fn(async () => {
        throw new Error('chunk missing');
      }),
      broadcast: vi.fn(() => {
        throw new Error('no window');
      }),
    });
    await expect(startAssistantRepair(opts)).resolves.toEqual({
      status: 'ran',
      hosts: { 'codex-cli': 'error' },
    });
    await expect(
      startAssistantRepair(
        options({
          isPackaged: () => {
            throw new Error('weird');
          },
        })
      )
    ).resolves.toEqual({ status: 'not_run', reason: 'error' });
  });
});
