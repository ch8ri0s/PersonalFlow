// SPDX-License-Identifier: EUPL-1.2
/**
 * `kg:settings:registerAssistant` (Story 92.3): validate, inject the user's
 * folders, delegate to the writer, return its step codes. Touches no service
 * (so no consent row can be written).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockApp = vi.hoisted(() => ({
  isPackaged: false,
  getAppPath: vi.fn(() => '/repo'),
  getPath: vi.fn((name: string) => `/injected/${name}`),
}));
vi.mock('electron', () => ({ app: mockApp }));

const mockRegisterAssistant = vi.hoisted(() => vi.fn());
vi.mock('../../../../../src/electron/mcp/hostConfig/registerAssistant', () => ({
  registerAssistant: mockRegisterAssistant,
}));

import {
  registerAssistantRegistrationHandlers,
  resolveAssistantRegistrationEnv,
} from '../../../../../src/electron/handlers/migrated/assistantRegistrationHandlers';
import {
  REGISTRABLE_HOST_IDS,
  settingsRegisterAssistantSchema,
} from '../../../../../src/electron/validation/settingsSchemas';
import { ASSISTANT_HOST_TABLE } from '../../../../../src/electron/mcp/assistantHostTable';
import { runForHost } from '../../../../../src/electron/mcp/hostConfig/hostWriteQueue';
import {
  listAssistantRepairOutcomes,
  resetAssistantRepairStore,
  setAssistantRepairOutcome,
} from '../../../../../src/electron/mcp/hostConfig/assistantRepairStore';
import {
  expectRegisteredChannels,
  makeMockFactory,
} from '../../../handlers/helpers/handlerTestKit';

const CHANNEL = 'kg:settings:registerAssistant';

/** Any read of a service throws: the handler must not touch one. */
const untouchableServices = new Proxy(
  {},
  {
    get(_target, key) {
      throw new Error(`handler touched services.${String(key)}`);
    },
  }
);

beforeEach(() => {
  mockRegisterAssistant.mockReset();
});

describe('registerAssistantRegistrationHandlers', () => {
  it('registers exactly kg:settings:registerAssistant', () => {
    const { factory } = makeMockFactory();
    registerAssistantRegistrationHandlers(factory, untouchableServices);
    expectRegisteredChannels(factory, [CHANNEL]);
  });

  it('Story 92.9: runs in the host write chain, after an earlier step for that host', async () => {
    mockRegisterAssistant.mockResolvedValue({
      host_id: 'codex-cli',
      server: { status: 'up_to_date', path: '/h/.codex/config.toml' },
    });
    const { factory, registeredHandlers } = makeMockFactory();
    registerAssistantRegistrationHandlers(factory, untouchableServices, () => ({
      platform: 'darwin',
      homeDir: '/h',
      appDataDir: '/a',
      downloadsDir: '/d',
    }));
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const step = runForHost('codex-cli', () => held);
    const registering = registeredHandlers
      .get(CHANNEL)!
      .handler({ host_id: 'codex-cli' });
    await new Promise((r) => setTimeout(r, 0));
    expect(mockRegisterAssistant).not.toHaveBeenCalled();
    release();
    await step;
    await registering;
    expect(mockRegisterAssistant).toHaveBeenCalledTimes(1);
  });

  it('Story 92.9: a server step that did not fail clears the host repair outcome; a failed one keeps it', async () => {
    resetAssistantRepairStore();
    const { factory, registeredHandlers } = makeMockFactory();
    registerAssistantRegistrationHandlers(factory, untouchableServices, () => ({
      platform: 'darwin',
      homeDir: '/h',
      appDataDir: '/a',
      downloadsDir: '/d',
    }));
    const register = () =>
      registeredHandlers.get(CHANNEL)!.handler({ host_id: 'codex-cli' });
    setAssistantRepairOutcome({
      host_id: 'codex-cli',
      status: 'repair_failed',
      code: 'CONFIG_MALFORMED',
      path: '/h/.codex/config.toml',
    });
    mockRegisterAssistant.mockResolvedValueOnce({
      host_id: 'codex-cli',
      server: {
        status: 'failed',
        code: 'CONFIG_MALFORMED',
        retryable: true,
        path: '/h/.codex/config.toml',
      },
      skills: { status: 'skipped' },
      restart_required: false,
    });
    await register();
    expect(listAssistantRepairOutcomes()).toHaveLength(1);
    mockRegisterAssistant.mockResolvedValueOnce({
      host_id: 'codex-cli',
      server: { status: 'up_to_date', path: '/h/.codex/config.toml' },
      skills: { status: 'up_to_date', path: '/h/.agents/skills' },
      restart_required: false,
    });
    await register();
    expect(listAssistantRepairOutcomes()).toEqual([]);
  });

  it('delegates with the resolved folders and returns the step codes unchanged', async () => {
    const data = {
      host_id: 'codex-cli',
      server: {
        status: 'registered',
        path: '/h/.codex/config.toml',
        backup_path: null,
      },
      skills: { status: 'installed', path: '/h/.agents/skills' },
      restart_required: true,
    };
    mockRegisterAssistant.mockResolvedValue(data);
    const resolveEnv = vi.fn(() => ({
      platform: 'darwin' as const,
      homeDir: '/tmp/h',
      appDataDir: '/tmp/a',
      downloadsDir: '/tmp/d',
    }));
    const { factory, registeredHandlers } = makeMockFactory();
    registerAssistantRegistrationHandlers(
      factory,
      untouchableServices,
      resolveEnv
    );

    const result = await registeredHandlers
      .get(CHANNEL)!
      .handler({ host_id: 'codex-cli' });

    expect(result).toEqual({ success: true, data });
    expect(mockRegisterAssistant).toHaveBeenCalledWith(
      'codex-cli',
      resolveEnv.mock.results[0].value
    );
  });

  it('resolves home, appData and Downloads from Electron', () => {
    expect(resolveAssistantRegistrationEnv()).toEqual({
      platform: process.platform,
      homeDir: '/injected/home',
      appDataDir: '/injected/appData',
      downloadsDir: '/injected/downloads',
    });
  });
});

describe('settingsRegisterAssistantSchema', () => {
  it('accepts exactly the host-table row ids', () => {
    expect([...REGISTRABLE_HOST_IDS].sort()).toEqual(
      ASSISTANT_HOST_TABLE.map((row) => row.hostId).sort()
    );
    for (const id of REGISTRABLE_HOST_IDS) {
      expect(settingsRegisterAssistantSchema.parse({ host_id: id })).toEqual({
        host_id: id,
      });
    }
  });

  it.each([
    [{ host_id: 'chatgpt-desktop' }],
    [{ host_id: 'legacy-unnamed' }],
    [{ host_id: 'codex-cli', path: '/etc/passwd' }],
    [{}],
  ])('rejects %j', (input) => {
    expect(settingsRegisterAssistantSchema.safeParse(input).success).toBe(
      false
    );
  });
});
