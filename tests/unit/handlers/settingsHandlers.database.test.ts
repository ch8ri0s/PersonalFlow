import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock electron modules before imports
const mockShell = vi.hoisted(() => ({
  showItemInFolder: vi.fn(),
}));

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn((name: string) =>
      name === 'home' ? '/mock/home' : '/mock/userData'
    ),
    getAppPath: vi.fn().mockReturnValue('/mock/app'),
    getName: vi.fn().mockReturnValue('personalflow'),
    getVersion: vi.fn().mockReturnValue('0.4.0'),
  },
  shell: mockShell,
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(false),
  },
}));

// Story 92.1: the refusal predicate itself is covered in mcpPackaging.test.ts;
// here only the handler's branch on its result is under test.
const mockSnippetRefusal = vi.hoisted(() =>
  vi.fn((): LaunchRefusal | null => null)
);
vi.mock(
  '../../../src/electron/mcp/mcpLaunchConfig',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('../../../src/electron/mcp/mcpLaunchConfig')
    >()),
    resolveSnippetRefusal: mockSnippetRefusal,
  })
);

vi.mock('../../../src/electron/appSetup', () => ({
  paths: {
    dbPath: '/mock/userData/database-dev.db',
    userDataPath: '/mock/userData',
  },
}));

import { shell } from 'electron';
import type { LaunchRefusal } from '../../../src/shared/agentSurface/agentSurfaceTypes';
import { HIDDEN_SOURCES } from '../../../src/shared/hiddenSources';
import { registerSettingsHandlers } from '../../../src/electron/handlers/migrated/settingsHandlers';
import type { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('Settings Database IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let registeredHandlers: Map<string, any>;
  let mockServices: Services;

  beforeEach(() => {
    vi.clearAllMocks();

    ({ factory, registeredHandlers } = makeMockFactory());

    mockServices = {
      kgSettingsService: {
        getDatabaseInfo: vi.fn(),
        getEncryptionStatus: vi.fn(),
        getSetting: vi.fn(),
        setSetting: vi.fn(),
        updateSettings: vi.fn(),
        deleteSetting: vi.fn(),
        getAllSettings: vi.fn(),
      },
    } as any;

    registerSettingsHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'kg:settings:get',
        'kg:settings:update',
        'kg:settings:delete',
        'kg:settings:getAll',
        'kg:settings:getDatabaseInfo',
        'kg:settings:showDatabaseFolder',
        'kg:settings:listAssistants',
        'kg:settings:getHiddenSources',
        'kg:settings:getEncryptionStatus',
        'kg:settings:exportDatabase',
        'kg:settings:getNotesPath',
        'kg:settings:changeNotesPath',
        'kg:settings:showNotesFolder',
        'kg:settings:set',
      ]);
    });
  });

  describe('kg:settings:getDatabaseInfo', () => {
    it('should call getDatabaseInfo with the database path', async () => {
      (
        mockServices.kgSettingsService!.getDatabaseInfo as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: true,
        data: {
          database_path: '/mock/userData/database-dev.db',
          file_size_bytes: 1048576,
          last_modified: '2026-02-15T10:00:00.000Z',
        },
      });

      const handler = registeredHandlers.get('kg:settings:getDatabaseInfo');
      expect(handler).toBeDefined();

      const result = await handler.handler();

      // The snippets are rendered in the main process so the settings UI
      // never rebuilds a path or command of its own (#737). Story 70.5: they
      // launch the proxy, so none carries the database.
      const [dbPath, mcp] = (
        mockServices.kgSettingsService!.getDatabaseInfo as ReturnType<
          typeof vi.fn
        >
      ).mock.calls[0];
      expect(dbPath).toBe('/mock/userData/database-dev.db');
      const parsed = JSON.parse(mcp.config_json);
      // Story 70.1: the ledger descriptor travels as a launch argument.
      expect(parsed.mcpServers.personalflow.args).toEqual([
        mcp.server_path,
        '--descriptor',
        '/mock/userData/agent-ledger/descriptor.json',
      ]);
      expect(mcp.config_json).not.toContain('PERSONALFLOW_DB_PATH');
      expect(mcp.config_json).not.toContain('PERSONALFLOW_MCP');
      expect(mcp.claude_code_snippet).toContain('--host claude-code');
      expect(mcp.claude_code_snippet).toContain('--profile full');
      expect(mcp.codex_snippet).toContain('"--host", "codex-cli"');
      expect(mcp.codex_snippet).toContain(
        '"--descriptor", "/mock/userData/agent-ledger/descriptor.json"'
      );
      // Story 92.6: the copyable setup's Claude Desktop entry and Skill Pack
      // install command, into the home folder (not userData).
      const desktop = JSON.parse(mcp.claude_desktop_snippet);
      expect(desktop.mcpServers.personalflow.args).toEqual([
        mcp.server_path,
        '--descriptor',
        '/mock/userData/agent-ledger/descriptor.json',
        '--host',
        'claude-desktop',
        '--profile',
        'full',
      ]);
      // Story 92.7: "Other assistant" connects under its own id, so its
      // first call waits for approval; the generic snippet is unchanged.
      const other = JSON.parse(mcp.other_snippet);
      expect(other.mcpServers.personalflow.args).toEqual([
        mcp.server_path,
        '--descriptor',
        '/mock/userData/agent-ledger/descriptor.json',
        '--host',
        'other-assistant',
        '--profile',
        'full',
      ]);
      expect(mcp.config_json).not.toContain('--host');
      // Dev and packaged alike run the app binary as Node (never bare node,
      // which GUI hosts cannot find on their minimal PATH).
      expect(mcp.skill_install_command).toBe(
        `ELECTRON_RUN_AS_NODE=1 ${process.execPath} ${mcp.server_path} --install-skill /mock/home/.agents/skills`
      );
      expect(result.success).toBe(true);
      expect(result.data.database_path).toBe('/mock/userData/database-dev.db');
      expect(result.data.file_size_bytes).toBe(1048576);
    });

    it('omits every snippet and passes the reason when refused (Story 92.1)', async () => {
      mockSnippetRefusal.mockReturnValueOnce('translocated');
      const getDatabaseInfo = mockServices.kgSettingsService!
        .getDatabaseInfo as ReturnType<typeof vi.fn>;
      getDatabaseInfo.mockResolvedValue({
        success: true,
        data: { database_path: '/mock/userData/database-dev.db' },
      });

      const handler = registeredHandlers.get('kg:settings:getDatabaseInfo');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      const [, mcp] = getDatabaseInfo.mock.calls[0];
      // No server path either: it would move with the app.
      expect(mcp).toEqual({ snippets_refused: 'translocated' });
    });

    it('should propagate service errors', async () => {
      (
        mockServices.kgSettingsService!.getDatabaseInfo as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: false,
        error: 'File not found',
      });

      const handler = registeredHandlers.get('kg:settings:getDatabaseInfo');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('File not found');
    });

    it('should return SERVICE_UNAVAILABLE when settings service is not available', async () => {
      const emptyServices = {} as Services;
      const { factory, registeredHandlers: handlers } = makeMockFactory();

      registerSettingsHandlers(factory, emptyServices);

      const handler = handlers.get('kg:settings:getDatabaseInfo');
      const result = await handler.handler();
      expect(result).toMatchObject({
        success: false,
        error: 'Settings service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('kg:settings:showDatabaseFolder', () => {
    it('should call shell.showItemInFolder with database path', async () => {
      const handler = registeredHandlers.get('kg:settings:showDatabaseFolder');
      expect(handler).toBeDefined();

      const result = await handler.handler();

      expect(mockShell.showItemInFolder).toHaveBeenCalledWith(
        '/mock/userData/database-dev.db'
      );
      expect(result.success).toBe(true);
    });
  });

  // Story 92.4: the picker's rows come from the AD-26 host table, never from
  // a list in the renderer. The pure builder is pinned per platform in
  // tests/unit/electron/mcp/assistantPickerRows.test.ts.
  describe('kg:settings:listAssistants', () => {
    const realPlatform = process.platform;
    const setPlatform = (value: string) =>
      Object.defineProperty(process, 'platform', {
        value,
        configurable: true,
      });

    afterEach(() => setPlatform(realPlatform));

    it('returns the darwin rows from the host table, needing no service', async () => {
      setPlatform('darwin');
      const handler = registeredHandlers.get('kg:settings:listAssistants');
      expect(handler.requires).toBeUndefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 60, windowMs: 60000 });

      const result = await handler.handler({}, undefined, undefined);

      expect(result).toEqual({
        success: true,
        data: [
          {
            host_id: 'claude-desktop',
            label_host_id: 'claude-desktop',
            verification: 'verified',
            registration: 'self',
            entry_present: null,
          },
          {
            host_id: 'codex-cli',
            label_host_id: 'chatgpt-desktop',
            verification: 'verified',
            registration: 'self',
            entry_present: null,
          },
        ],
      });
      expect(
        mockServices.kgSettingsService!.setSetting as ReturnType<typeof vi.fn>
      ).not.toHaveBeenCalled();
    });

    it('returns [] on a platform the table does not document', async () => {
      setPlatform('linux');
      const handler = registeredHandlers.get('kg:settings:listAssistants');
      expect(await handler.handler({}, undefined, undefined)).toEqual({
        success: true,
        data: [],
      });
    });

    it('accepts no parameters (strict empty schema)', () => {
      const handler = registeredHandlers.get('kg:settings:listAssistants');
      expect(handler.schema.safeParse({}).success).toBe(true);
      expect(handler.schema.safeParse({ platform: 'win32' }).success).toBe(
        false
      );
    });
  });

  // Story 89.2 (AD-31): the renderer's one source for the hidden list.
  describe('kg:settings:getHiddenSources', () => {
    it('returns the shared hidden-sources list, needing no service', async () => {
      const handler = registeredHandlers.get('kg:settings:getHiddenSources');
      expect(handler.requires).toBeUndefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 60, windowMs: 60000 });

      const result = await handler.handler({}, undefined, undefined);

      expect(result).toEqual({ success: true, data: [...HIDDEN_SOURCES] });
      // A copy: a caller mutating the answer never touches the constant.
      expect(result.data).not.toBe(HIDDEN_SOURCES);
    });

    it('accepts no parameters (strict empty schema)', () => {
      const handler = registeredHandlers.get('kg:settings:getHiddenSources');
      expect(handler.schema.safeParse({}).success).toBe(true);
      expect(handler.schema.safeParse({ source: 'gmail' }).success).toBe(false);
    });
  });

  describe('kg:settings:getEncryptionStatus', () => {
    it('should call getEncryptionStatus and return result', async () => {
      (
        mockServices.kgSettingsService!.getEncryptionStatus as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: true,
        data: {
          is_encrypted: true,
          encryption_method: 'AES-256 (SQLCipher)',
          cipher_version: '4.5.6',
          enabled_date: '2026-01-15T10:00:00.000Z',
        },
      });

      const handler = registeredHandlers.get('kg:settings:getEncryptionStatus');
      expect(handler).toBeDefined();

      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.is_encrypted).toBe(true);
      expect(result.data.encryption_method).toBe('AES-256 (SQLCipher)');
      expect(result.data.cipher_version).toBe('4.5.6');
      expect(result.data.enabled_date).toBe('2026-01-15T10:00:00.000Z');
    });

    it('should return unencrypted status when database is not encrypted', async () => {
      (
        mockServices.kgSettingsService!.getEncryptionStatus as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: true,
        data: {
          is_encrypted: false,
          encryption_method: null,
          cipher_version: null,
          enabled_date: null,
        },
      });

      const handler = registeredHandlers.get('kg:settings:getEncryptionStatus');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.is_encrypted).toBe(false);
      expect(result.data.encryption_method).toBeNull();
    });
  });
});
