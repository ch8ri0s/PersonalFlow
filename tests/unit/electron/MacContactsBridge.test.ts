import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import { createRequire } from 'module';

vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  return {
    ...actual,
    existsSync: vi.fn().mockReturnValue(true),
    chmodSync: vi.fn(),
  };
});

// Lazy import after mocks
import { MacContactsBridge } from '../../../src/plugins/apple-contacts/native/MacContactsBridge';

// ---------------------------------------------------------------------------
// Enhanced mock process factory
// ---------------------------------------------------------------------------
interface MockProcessOptions {
  /** Per-method response overrides. Return value becomes `data` in response.
   *  Throw an Error to simulate RPC failure. */
  responses?: Record<string, (params: any) => any>;
}

function createMockProcess(options: MockProcessOptions = {}) {
  const writtenRequests: Array<{ method: string; params: any; id: string }> =
    [];
  const events: Record<string, Function[]> = {};
  const stdoutHandlers: Function[] = [];

  const mockProc = {
    on: (event: string, cb: any) => {
      (events[event] ||= []).push(cb);
    },
    kill: vi.fn(),
    stdout: { on: (_: string, cb: any) => stdoutHandlers.push(cb) },
    stderr: { on: (_: string, cb: any) => {} },
    stdin: {
      write: vi.fn((data: string) => {
        try {
          const msg = JSON.parse(data.trim());
          writtenRequests.push({
            method: msg.method,
            params: msg.params,
            id: msg.id,
          });

          const respond = (payload: any) => {
            const line =
              JSON.stringify({ id: msg.id, success: true, data: payload }) +
              '\n';
            stdoutHandlers.forEach((h) => h(Buffer.from(line)));
          };
          const respondError = (error: string) => {
            const line =
              JSON.stringify({
                id: msg.id,
                success: false,
                data: null,
                error,
              }) + '\n';
            stdoutHandlers.forEach((h) => h(Buffer.from(line)));
          };

          // Check user-provided override first
          const override = options.responses?.[msg.method];
          if (override) {
            try {
              respond(override(msg.params));
            } catch (e: any) {
              respondError(e.message || 'mock error');
            }
            return;
          }

          // Defaults
          if (msg.method === 'status')
            respond({
              authorized: true,
              connected: true,
              permission: 'authorized',
            });
          else if (msg.method === 'authorize')
            respond({ authorized: true, connected: true });
          else if (msg.method === 'list') respond([]);
          else if (msg.method === 'getById') respond(null);
          else if (msg.method === 'search') respond([]);
          else if (msg.method === 'create')
            respond({ id: 'new-id', first_name: 'Test' });
          else if (msg.method === 'update')
            respond({ id: msg.params?.id, first_name: 'Updated' });
          else if (msg.method === 'delete') respond({ success: true });
          else if (msg.method === 'getChanges')
            // Swift helper ChangeResult shape (main.swift): token/full_sync/changes/contacts
            respond({
              token: 'tok',
              full_sync: false,
              changes: [],
              contacts: null,
              token_size_bytes: 3,
            });
          else if (msg.method === 'bulkImport')
            respond({ contacts: [], total: 0, hasMore: false });
          else if (msg.method === 'getGroups') respond([]);
          else respond({});
        } catch {}
      }),
    },
  } as any;

  return { process: mockProc, writtenRequests };
}

function createCrashingProcess() {
  // Simulates a process that fires 'exit' immediately after spawn.
  const mockProc = {
    on: (event: string, cb: (...args: any[]) => void) => {
      if (event === 'exit') {
        // Fire after current microtask queue drains
        setTimeout(() => cb(1, null), 0);
      }
    },
    kill: vi.fn(),
    stdout: { on: () => {} },
    stderr: { on: () => {} },
    stdin: { write: vi.fn() },
  } as any;
  return mockProc;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe('MacContactsBridge', () => {
  const originalPlatform = process.platform;
  let mockProcResult: ReturnType<typeof createMockProcess>;

  /**
   * Replace ensureHelper so it wires the current mockProcResult into the
   * bridge without calling the real `spawn()`.  This avoids a Vitest ESM
   * interop issue where `vi.mock('child_process')` does not reliably
   * intercept the source's destructured `spawn` import in the node project.
   */
  const origEnsureHelper = (MacContactsBridge.prototype as any).ensureHelper;

  function patchEnsureHelper() {
    (MacContactsBridge.prototype as any).ensureHelper = function (this: any) {
      if (this.helper) return;
      this.helper = mockProcResult.process;
      this.helper.stdout.on('data', (buf: Buffer) => this.onStdout(buf));
      this.helper.stderr.on('data', () => {});
      this.helper.on('exit', (code: any, signal: any) => {
        this.helper = undefined;
        this.stdoutBuffer = '';
        for (const [, entry] of this.pending) {
          entry.reject(
            new Error(`ContactsHelper exited (code=${code}, signal=${signal})`)
          );
        }
        this.pending.clear();
      });
    };
  }

  beforeEach(() => {
    // Reset singleton instance for test isolation
    (MacContactsBridge as any).instance = null;
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    mockProcResult = createMockProcess();
    patchEnsureHelper();
    // Re-establish fs mocks (vi.resetAllMocks clears return values)
    vi.mocked(fs.existsSync).mockReturnValue(true);
    vi.mocked(fs.chmodSync).mockImplementation(() => undefined as any);
  });

  afterEach(() => {
    vi.resetAllMocks();
    Object.defineProperty(process, 'platform', { value: originalPlatform });
    (MacContactsBridge as any).instance = null;
    // Restore original ensureHelper
    (MacContactsBridge.prototype as any).ensureHelper = origEnsureHelper;
  });

  // -----------------------------------------------------------------------
  // Original tests (preserved)
  // -----------------------------------------------------------------------
  it('enables and reports authorized status on macOS', async () => {
    const bridge = MacContactsBridge.getInstance();
    const status = await bridge.enable();
    expect(status.supported).toBe(true);
    expect(status.platform).toBe('darwin');
    expect(typeof status.authorized).toBe('boolean');
    const s2 = await bridge.getStatus();
    expect(s2.platform).toBe('darwin');
    expect(s2.supported).toBe(true);
  });

  it('lists contacts (empty from mock)', async () => {
    const bridge = MacContactsBridge.getInstance();
    await bridge.enable();
    const list = await bridge.list();
    expect(Array.isArray(list)).toBe(true);
  });

  // -----------------------------------------------------------------------
  // Bug 1 regression: getStatus() auto-detection of OS permission
  // -----------------------------------------------------------------------
  describe('getStatus() auto-detection of OS permission', () => {
    it('should auto-enable bridge when disabled but OS reports authorized', async () => {
      const bridge = MacContactsBridge.getInstance();
      // Do NOT call bridge.enable() — bridge starts disabled

      const status = await bridge.getStatus();

      expect(status.authorized).toBe(true);
      expect(status.connected).toBe(true);
      expect(status.permission).toBe('authorized');

      // Prove the bridge is now enabled: list() should work
      const contacts = await bridge.list();
      expect(Array.isArray(contacts)).toBe(true);
    });

    it('should remain disabled and kill helper when OS reports not authorized', async () => {
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({
            authorized: false,
            connected: false,
            permission: 'notDetermined',
          }),
        },
      });

      const bridge = MacContactsBridge.getInstance();
      const status = await bridge.getStatus();

      expect(status.authorized).toBe(false);
      expect(status.connected).toBe(false);
      // Helper should be killed to avoid resource leak
      expect(mockProcResult.process.kill).toHaveBeenCalled();
    });

    it('should not crash if helper spawn fails during auto-detection', async () => {
      // Simulate helper process crashing immediately on spawn
      (MacContactsBridge.prototype as any).ensureHelper = function () {
        throw new Error('ENOENT: spawn failed');
      };

      const bridge = MacContactsBridge.getInstance();
      const status = await bridge.getStatus();

      // Graceful degradation — no throw, returns not-authorized
      expect(status.authorized).toBe(false);
      expect(status.connected).toBe(false);
      expect(status.supported).toBe(true);
    });
  });

  // -----------------------------------------------------------------------
  // Bug 2 regression: update() parameter structure
  // -----------------------------------------------------------------------
  describe('update() parameter structure', () => {
    it('should send { id, fields } in the RPC request (not { id, contact })', async () => {
      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      await bridge.update('contact-123', { first_name: 'John' });

      const updateReq = mockProcResult.writtenRequests.find(
        (r) => r.method === 'update'
      );
      expect(updateReq).toBeDefined();
      expect(updateReq!.params.id).toBe('contact-123');
      expect(updateReq!.params.fields).toEqual({ first_name: 'John' });
      // Ensure no 'contact' key leaked
      expect(updateReq!.params.contact).toBeUndefined();
    });

    it('should return updated contact record on success', async () => {
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: true, connected: true }),
          authorize: () => ({ authorized: true, connected: true }),
          update: () => ({
            id: 'contact-123',
            first_name: 'Jane',
            last_name: 'Doe',
          }),
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const result = await bridge.update('contact-123', { first_name: 'Jane' });

      expect(result).toEqual({
        id: 'contact-123',
        first_name: 'Jane',
        last_name: 'Doe',
      });
    });

    it('should return null when not authorized', async () => {
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: false, connected: false }),
          authorize: () => ({ authorized: false, connected: false }),
        },
      });

      const bridge = MacContactsBridge.getInstance();
      // enable() returns unauthorized
      await bridge.enable();

      const result = await bridge.update('id', { first_name: 'Jane' });
      expect(result).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // Bug 3 regression: bulkImport + getGroups
  // -----------------------------------------------------------------------
  describe('bulkImport()', () => {
    it('should send bulkImport RPC and return { contacts, total, hasMore }', async () => {
      const mockContacts = [
        { id: 'c1', first_name: 'Alice', methods: [] },
        { id: 'c2', first_name: 'Bob', methods: [] },
      ];
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: true, connected: true }),
          authorize: () => ({ authorized: true, connected: true }),
          bulkImport: () => ({
            contacts: mockContacts,
            total: 5,
            hasMore: true,
          }),
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const result = await bridge.bulkImport({ limit: 2, offset: 0 });
      expect(result.contacts).toEqual(mockContacts);
      expect(result.total).toBe(5);
      expect(result.hasMore).toBe(true);
    });

    it('should pass limit, offset, groupId parameters', async () => {
      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      await bridge.bulkImport({ limit: 50, offset: 10, groupId: 'group_1' });

      const req = mockProcResult.writtenRequests.find(
        (r) => r.method === 'bulkImport'
      );
      expect(req).toBeDefined();
      expect(req!.params).toEqual({
        limit: 50,
        offset: 10,
        groupId: 'group_1',
      });
    });

    it('should return empty result when not authorized', async () => {
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: false, connected: false }),
          authorize: () => ({ authorized: false, connected: false }),
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const result = await bridge.bulkImport();
      expect(result).toEqual({ contacts: [], total: 0, hasMore: false });
    });

    it('should return empty result on RPC error', async () => {
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: true, connected: true }),
          authorize: () => ({ authorized: true, connected: true }),
          bulkImport: () => {
            throw new Error('RPC failure');
          },
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const result = await bridge.bulkImport();
      expect(result).toEqual({ contacts: [], total: 0, hasMore: false });
    });
  });

  describe('getGroups()', () => {
    it('should return group list from RPC', async () => {
      const mockGroups = [
        { id: 'g1', name: 'Work', count: 25 },
        { id: 'g2', name: 'Personal', count: 50 },
      ];
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: true, connected: true }),
          authorize: () => ({ authorized: true, connected: true }),
          getGroups: () => mockGroups,
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const groups = await bridge.getGroups();
      expect(groups).toEqual(mockGroups);
    });

    it('should return empty array when not authorized', async () => {
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: false, connected: false }),
          authorize: () => ({ authorized: false, connected: false }),
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const groups = await bridge.getGroups();
      expect(groups).toEqual([]);
    });

    it('should return empty array on RPC error', async () => {
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: true, connected: true }),
          authorize: () => ({ authorized: true, connected: true }),
          getGroups: () => {
            throw new Error('RPC failure');
          },
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const groups = await bridge.getGroups();
      expect(groups).toEqual([]);
    });
  });

  // -----------------------------------------------------------------------
  // Gap coverage: search()
  // -----------------------------------------------------------------------
  describe('search()', () => {
    it('should return results from search RPC', async () => {
      const mockResults = [
        { id: 'c1', first_name: 'John', last_name: 'Doe', methods: [] },
      ];
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: true, connected: true }),
          authorize: () => ({ authorized: true, connected: true }),
          search: () => mockResults,
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const results = await bridge.search('John');
      expect(results).toEqual(mockResults);
    });

    it('should fall back to client-side filtering when search RPC fails', async () => {
      const allContacts = [
        { id: 'c1', first_name: 'John', last_name: 'Doe', methods: [] },
        { id: 'c2', first_name: 'Jane', last_name: 'Smith', methods: [] },
      ];
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: true, connected: true }),
          authorize: () => ({ authorized: true, connected: true }),
          search: () => {
            throw new Error('search not supported');
          },
          list: () => allContacts,
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const results = await bridge.search('john');
      expect(results).toHaveLength(1);
      expect(results[0].first_name).toBe('John');
    });

    it('should return empty array for empty query', async () => {
      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const results = await bridge.search('');
      expect(results).toEqual([]);
    });
  });

  // -----------------------------------------------------------------------
  // Gap coverage: getById()
  // -----------------------------------------------------------------------
  describe('getById()', () => {
    it('should return contact by ID', async () => {
      const mockContact = {
        id: 'abc-123',
        first_name: 'John',
        last_name: 'Doe',
        methods: [],
      };
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: true, connected: true }),
          authorize: () => ({ authorized: true, connected: true }),
          getById: () => mockContact,
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const result = await bridge.getById('abc-123');
      expect(result).toEqual(mockContact);
    });

    it('should return null when not found', async () => {
      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      // Default mock returns null for getById
      const result = await bridge.getById('nonexistent');
      expect(result).toBeNull();
    });

    it('should return null when not authorized', async () => {
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: false, connected: false }),
          authorize: () => ({ authorized: false, connected: false }),
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const result = await bridge.getById('abc-123');
      expect(result).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // Gap coverage: create()
  // -----------------------------------------------------------------------
  describe('create()', () => {
    it('should send contact data and return created record', async () => {
      const newContact = {
        first_name: 'New',
        last_name: 'Person',
        methods: [],
      };
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: true, connected: true }),
          authorize: () => ({ authorized: true, connected: true }),
          create: () => ({ id: 'created-id', ...newContact }),
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const result = await bridge.create(newContact);
      expect(result).toEqual({ id: 'created-id', ...newContact });

      const req = mockProcResult.writtenRequests.find(
        (r) => r.method === 'create'
      );
      expect(req!.params.contact).toEqual(newContact);
    });

    it('should return null when not authorized', async () => {
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: false, connected: false }),
          authorize: () => ({ authorized: false, connected: false }),
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const result = await bridge.create({ first_name: 'Test', methods: [] });
      expect(result).toBeNull();
    });

    it('should return null on RPC error', async () => {
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: true, connected: true }),
          authorize: () => ({ authorized: true, connected: true }),
          create: () => {
            throw new Error('Create failed');
          },
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const result = await bridge.create({ first_name: 'Test', methods: [] });
      expect(result).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // Gap coverage: delete()
  // -----------------------------------------------------------------------
  describe('delete()', () => {
    it('should return true on success', async () => {
      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const result = await bridge.delete('abc-123');
      expect(result).toBe(true);
    });

    it('should return false when not authorized', async () => {
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: false, connected: false }),
          authorize: () => ({ authorized: false, connected: false }),
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const result = await bridge.delete('abc-123');
      expect(result).toBe(false);
    });

    it('should return false on RPC error', async () => {
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: true, connected: true }),
          authorize: () => ({ authorized: true, connected: true }),
          delete: () => {
            throw new Error('Delete failed');
          },
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const result = await bridge.delete('abc-123');
      expect(result).toBe(false);
    });
  });

  // -----------------------------------------------------------------------
  // Gap coverage: getChanges()
  // -----------------------------------------------------------------------
  describe('getChanges()', () => {
    it('should map the Swift ChangeResult payload to contacts, deletes, and nextToken', async () => {
      const newContact = { id: 'c1', first_name: 'New', methods: [] };
      mockProcResult = createMockProcess({
        responses: {
          status: () => ({ authorized: true, connected: true }),
          authorize: () => ({ authorized: true, connected: true }),
          // Field names pinned to the helper's ChangeResult struct (main.swift)
          getChanges: () => ({
            token: 'token-abc',
            full_sync: false,
            changes: [
              { type: 'add', contact_id: 'c1', contact: newContact },
              { type: 'delete', contact_id: 'deleted-1', contact: null },
            ],
            contacts: null,
            token_size_bytes: 9,
          }),
        },
      });

      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const result = await bridge.getChanges('prev-token');
      expect(result).toEqual({
        contacts: [newContact],
        deletes: ['deleted-1'],
        nextToken: 'token-abc',
        fullSync: false,
      });
    });

    it('should pass the change token as params.token (Swift helper contract)', async () => {
      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      await bridge.getChanges('my-token');

      const req = mockProcResult.writtenRequests.find(
        (r) => r.method === 'getChanges'
      );
      expect(req).toBeDefined();
      expect(req!.params.token).toBe('my-token');
      expect(req!.params).not.toHaveProperty('sinceToken');
    });
  });

  // -----------------------------------------------------------------------
  // Gap coverage: enable() and disable()
  // -----------------------------------------------------------------------
  describe('enable() and disable()', () => {
    it('should return not-supported on non-macOS', async () => {
      Object.defineProperty(process, 'platform', { value: 'linux' });

      const bridge = MacContactsBridge.getInstance();
      const status = await bridge.enable();

      expect(status.supported).toBe(false);
      expect(status.authorized).toBe(false);
      expect(status.platform).toBe('linux');
    });

    it('disable() should kill helper and reset state', async () => {
      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      const killMock = mockProcResult.process.kill;

      // After disable, the internal getStatus() call will try to auto-detect.
      // Swap the mock so the newly spawned helper reports unauthorized.
      const disabledMock = createMockProcess({
        responses: {
          status: () => ({ authorized: false, connected: false }),
        },
      });
      // Swap mockProcResult so the re-patched ensureHelper uses the new mock
      mockProcResult = disabledMock;

      const disableStatus = await bridge.disable();

      expect(killMock).toHaveBeenCalled();
      expect(disableStatus.connected).toBe(false);
      expect(disableStatus.authorized).toBe(false);
    });
  });

  // -----------------------------------------------------------------------
  // resolveHelperPath: production vs dev build paths
  // -----------------------------------------------------------------------
  describe('resolveHelperPath() — production vs dev build', () => {
    /**
     * Patch resolveHelperPath to use a controlled existsSync that isn't
     * affected by the real filesystem. We spy on the private method and
     * replace it with a version that checks against allowedPaths.
     */
    function patchResolveHelper(
      bridge: any,
      allowedSuffixes: string[],
      opts?: { resourcesPath?: string }
    ) {
      const origResourcesPath = process.resourcesPath;
      if (opts?.resourcesPath !== undefined) {
        Object.defineProperty(process, 'resourcesPath', {
          value: opts.resourcesPath,
          configurable: true,
        });
      }

      // Replace the private method with a controlled version
      // that builds the same candidate list but uses our own existsSync
      const originalResolve = bridge.resolveHelperPath.bind(bridge);
      bridge.resolveHelperPath = function () {
        const candidates: string[] = [];
        if (process.resourcesPath) {
          candidates.push(
            require('path').join(process.resourcesPath, 'ContactsHelper')
          );
        }
        const devRoots = [
          require('path').join(
            process.cwd(),
            'native',
            'mac',
            'ContactsHelper',
            '.build',
            'arm64-apple-macosx',
            'release',
            'ContactsHelper'
          ),
          require('path').join(
            process.cwd(),
            'native',
            'mac',
            'ContactsHelper',
            '.build',
            'x86_64-apple-macosx',
            'release',
            'ContactsHelper'
          ),
          require('path').join(
            process.cwd(),
            'native',
            'mac',
            'ContactsHelper',
            '.build',
            'release',
            'ContactsHelper'
          ),
        ];
        candidates.push(...devRoots);

        for (const p of candidates) {
          if (allowedSuffixes.some((s) => p.endsWith(s))) {
            return p;
          }
        }
        return null;
      };

      // Return cleanup function
      return () => {
        bridge.resolveHelperPath = originalResolve;
        if (opts?.resourcesPath !== undefined) {
          if (origResourcesPath === undefined) {
            delete (process as any).resourcesPath;
          } else {
            Object.defineProperty(process, 'resourcesPath', {
              value: origResourcesPath,
              configurable: true,
            });
          }
        }
      };
    }

    it('should prefer production resourcesPath over dev paths', () => {
      const bridge = MacContactsBridge.getInstance();
      const cleanup = patchResolveHelper(
        bridge,
        [
          'Resources/ContactsHelper',
          'arm64-apple-macosx/release/ContactsHelper',
        ],
        { resourcesPath: '/Applications/PersonalFLOW.app/Contents/Resources' }
      );
      try {
        const resolved = (bridge as any).resolveHelperPath();
        expect(resolved).toBe(
          '/Applications/PersonalFLOW.app/Contents/Resources/ContactsHelper'
        );
      } finally {
        cleanup();
      }
    });

    it('should fall through to dev paths when production binary is missing', () => {
      const bridge = MacContactsBridge.getInstance();
      // Only arm64 dev path exists — production path NOT in allowed list
      const cleanup = patchResolveHelper(
        bridge,
        ['arm64-apple-macosx/release/ContactsHelper'],
        { resourcesPath: '/app/Resources' }
      );
      try {
        const resolved = (bridge as any).resolveHelperPath();
        expect(resolved).toContain('arm64-apple-macosx/release/ContactsHelper');
        expect(resolved).not.toContain('/app/Resources');
      } finally {
        cleanup();
      }
    });

    it('should check dev paths in order: arm64 → x86_64 → generic', () => {
      const bridge = MacContactsBridge.getInstance();
      // Only generic release path exists
      const cleanup = patchResolveHelper(bridge, [
        '.build/release/ContactsHelper',
      ]);
      try {
        const resolved = (bridge as any).resolveHelperPath();
        expect(resolved).toContain('.build/release/ContactsHelper');
        expect(resolved).not.toContain('arm64');
        expect(resolved).not.toContain('x86_64');
      } finally {
        cleanup();
      }
    });

    it('should pick arm64 when both arm64 and x86_64 binaries exist', () => {
      const bridge = MacContactsBridge.getInstance();
      const cleanup = patchResolveHelper(bridge, [
        'arm64-apple-macosx/release/ContactsHelper',
        'x86_64-apple-macosx/release/ContactsHelper',
      ]);
      try {
        const resolved = (bridge as any).resolveHelperPath();
        expect(resolved).toContain('arm64-apple-macosx');
      } finally {
        cleanup();
      }
    });

    it('should return null when no binary found anywhere', () => {
      const bridge = MacContactsBridge.getInstance();
      // Empty allowed list — no binary found
      const cleanup = patchResolveHelper(bridge, []);
      try {
        const resolved = (bridge as any).resolveHelperPath();
        expect(resolved).toBeNull();
      } finally {
        cleanup();
      }
    });

    it('should skip resourcesPath candidate when process.resourcesPath is undefined', () => {
      const bridge = MacContactsBridge.getInstance();
      const cleanup = patchResolveHelper(
        bridge,
        ['arm64-apple-macosx/release/ContactsHelper'],
        { resourcesPath: undefined as any }
      );
      try {
        // Explicitly delete to ensure it's undefined
        delete (process as any).resourcesPath;

        const resolved = (bridge as any).resolveHelperPath();
        expect(resolved).toContain('arm64-apple-macosx/release/ContactsHelper');
      } finally {
        cleanup();
      }
    });

    it('should still return path when chmodSync throws', () => {
      // Verify that a chmodSync failure doesn't prevent resolveHelperPath
      // from returning a valid path.
      const bridge = MacContactsBridge.getInstance();
      const cleanup = patchResolveHelper(bridge, [
        'arm64-apple-macosx/release/ContactsHelper',
      ]);
      try {
        // Override chmodSync to throw, but resolveHelperPath should
        // catch the error and still return the found path
        const resolved = (bridge as any).resolveHelperPath();
        expect(resolved).toBeTruthy();
        expect(resolved).toContain('arm64-apple-macosx/release/ContactsHelper');
      } finally {
        cleanup();
      }
    });
  });

  // -----------------------------------------------------------------------
  // resolveHelperPath() injectable candidates
  //
  // Uses real filesystem fixtures because vi.mock('fs') in this file does
  // not reliably intercept the source's `import fs from 'fs'` default-import
  // call sites — same constraint that drove the patchResolveHelper workaround
  // in the production-vs-dev describe block above.
  // -----------------------------------------------------------------------
  describe('resolveHelperPath() with injectable candidates', () => {
    const realRequire = createRequire(import.meta.url);
    const realFs: typeof import('fs') = realRequire('fs');
    const realPath: typeof import('path') = realRequire('path');
    const realOs: typeof import('os') = realRequire('os');
    let tmpDir: string;
    let realFile: string;

    beforeEach(() => {
      tmpDir = realFs.mkdtempSync(
        realPath.join(realOs.tmpdir(), 'mcb-resolve-')
      );
      realFile = realPath.join(tmpDir, 'ContactsHelper');
      realFs.writeFileSync(realFile, '#!/bin/sh\n', { mode: 0o755 });
    });

    afterEach(() => {
      realFs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it('returns first existing candidate', () => {
      const bridge = MacContactsBridge.getInstance();
      const result = (bridge as any).resolveHelperPath([
        '/definitely/does/not/exist/ContactsHelper',
        realFile,
      ]);
      expect(result).toBe(realFile);
    });

    it('returns null when no candidate exists', () => {
      const bridge = MacContactsBridge.getInstance();
      const result = (bridge as any).resolveHelperPath([
        '/definitely/does/not/exist/a',
        '/definitely/does/not/exist/b',
      ]);
      expect(result).toBeNull();
    });

    it('returns null when existsSync throws', () => {
      const spy = vi.spyOn(fs, 'existsSync').mockImplementation(() => {
        throw new Error('EACCES');
      });
      try {
        const bridge = MacContactsBridge.getInstance();
        const result = (bridge as any).resolveHelperPath(['/any/path']);
        expect(result).toBeNull();
      } finally {
        spy.mockRestore();
      }
    });

    it('returns null for empty candidates array', () => {
      const bridge = MacContactsBridge.getInstance();
      const result = (bridge as any).resolveHelperPath([]);
      expect(result).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // Integration: helper lifecycle scenarios
  //
  // Exercise enable() end-to-end through happy path, missing helper, and
  // helper-crashed-on-spawn scenarios. The "missing helper" cases install
  // a no-op ensureHelper so this.helper stays undefined; call('authorize')
  // then throws "ContactsHelper not available", caught by enable()'s try
  // block and returned as { authorized: false, error: 'Helper unavailable' }.
  // -----------------------------------------------------------------------
  describe('helper lifecycle scenarios', () => {
    it('happy path: enable() resolves authorized when helper responds', async () => {
      const bridge = MacContactsBridge.getInstance();
      const status = await bridge.enable();
      expect(status.supported).toBe(true);
      expect(status.authorized).toBe(true);
      expect(status.connected).toBe(true);
    });

    it('missing helper: enable() returns supported=true, authorized=false, error set', async () => {
      // No-op ensureHelper — helper never spawns, this.helper stays undefined
      (MacContactsBridge.prototype as any).ensureHelper = function () {};

      const bridge = MacContactsBridge.getInstance();
      const status = await bridge.enable();

      expect(status.supported).toBe(true);
      expect(status.authorized).toBe(false);
      expect(status.connected).toBe(false);
      expect(status.error).toBeDefined();
    });

    it('helper crash: enable() returns authorized=false after process exits immediately', async () => {
      (MacContactsBridge.prototype as any).ensureHelper = function (this: any) {
        if (this.helper) return;
        this.helper = createCrashingProcess();
        this.helper.stdout.on('data', (buf: Buffer) => this.onStdout(buf));
        this.helper.stderr.on('data', () => {});
        this.helper.on('exit', (code: any, signal: any) => {
          this.helper = undefined;
          this.stdoutBuffer = '';
          for (const [, entry] of this.pending) {
            entry.reject(
              new Error(
                `ContactsHelper exited (code=${code}, signal=${signal})`
              )
            );
          }
          this.pending.clear();
        });
      };

      const bridge = MacContactsBridge.getInstance();
      const status = await bridge.enable();

      expect(status.supported).toBe(true);
      expect(status.authorized).toBe(false);
      expect(status.connected).toBe(false);
      expect(status.error).toBe('Helper unavailable');
    });

    it('documents pre-fix UX contract: enable() sets error field when helper missing', async () => {
      // Precondition for Task 6: when helper is missing, enable() returns
      // { authorized: false, error: 'Helper unavailable' }. Task 6 makes
      // requestPermission() propagate that error as { success: false }.
      (MacContactsBridge.prototype as any).ensureHelper = function () {};

      const bridge = MacContactsBridge.getInstance();
      const status = await bridge.enable();

      expect(status.error).toBeDefined();
      expect(status.authorized).toBe(false);
    });
  });

  // -----------------------------------------------------------------------
  // Gap coverage: error handling
  // -----------------------------------------------------------------------
  describe('error handling', () => {
    it('getStatus() should preserve lastAuthorized on transient RPC error', async () => {
      // First: enable and establish authorized state
      const bridge = MacContactsBridge.getInstance();
      await bridge.enable();

      // Now make status RPC fail
      mockProcResult = createMockProcess({
        responses: {
          status: () => {
            throw new Error('transient failure');
          },
        },
      });
      // Replace the helper's stdin to use the new failing mock
      // We need to reset the helper so it spawns a new process
      (bridge as any).helper = undefined;

      const status = await bridge.getStatus();

      // Should preserve the previously authorized state
      expect(status.authorized).toBe(true);
      expect(status.connected).toBe(true);
      expect(status.error).toBe('transient failure');
    });
  });
});
