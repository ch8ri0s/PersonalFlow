// SPDX-License-Identifier: EUPL-1.2
/**
 * installAgentDispatcher (Story 70.2): builds the pack from the live tree and
 * installs the dispatcher; never throws.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const buildPack = vi.hoisted(() => vi.fn());

vi.mock(
  '../../../../../src/core/composition/agentSurface/buildAgentSurfaceServices',
  () => ({ buildAgentSurfaceServices: buildPack })
);
vi.mock('../../../../../src/electron/serviceManager', () => ({
  getElectronServices: vi.fn(() => null),
}));
vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { installAgentDispatcher } from '../../../../../src/electron/main/agentDispatcher/installAgentDispatcher';
import type { ElectronServices } from '../../../../../src/core/composition/types';
import type { AgentLedgerCallHandler } from '../../../../../src/electron/main/agentLedger';
import { readAgentErrorCode } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import {
  FULL_CONTEXT,
  fakeGrants,
  fakeSettings,
  memoryKeychain,
  recordingAuditSink,
  stubPack,
} from './dispatcherTestKit';

describe('installAgentDispatcher', () => {
  let audit: ReturnType<typeof recordingAuditSink>;

  beforeEach(() => {
    audit = recordingAuditSink();
    buildPack.mockReset().mockResolvedValue(stubPack(audit.sink));
  });

  it('does nothing before services are ready', async () => {
    const install = vi.fn();
    expect(
      await installAgentDispatcher({ getElectronServices: () => null, install })
    ).toBe(false);
    expect(install).not.toHaveBeenCalled();
    expect(buildPack).not.toHaveBeenCalled();
  });

  it('reads the service manager by default', async () => {
    const install = vi.fn();
    const manager = await import('../../../../../src/electron/serviceManager');
    expect(await installAgentDispatcher({ install })).toBe(false);
    expect(manager.getElectronServices).toHaveBeenCalled();
  });

  it('installs a dispatcher whose gate reads the live settings service', async () => {
    const settings = fakeSettings({ mcp_enabled: false });
    let tree: ElectronServices | null = {
      userSettings: { settingsService: settings.service },
    } as unknown as ElectronServices;
    let installed: AgentLedgerCallHandler | null = null;

    const { keychain, store } = memoryKeychain();
    expect(
      await installAgentDispatcher({
        getElectronServices: () => tree,
        install: (handler) => {
          installed = handler;
        },
        keychain,
      })
    ).toBe(true);
    expect(buildPack).toHaveBeenCalledWith(tree);

    const call = { name: 'crm-summary' };
    expect(readAgentErrorCode(await installed!.call(FULL_CONTEXT, call))).toBe(
      'MCP_DISABLED'
    );
    expect(readAgentErrorCode(await installed!.call(FULL_CONTEXT, call))).toBe(
      'MCP_DISABLED'
    );
    // Same host and reason within 10 s: one row, the repeat coalesced.
    expect(audit.records).toHaveLength(1);
    expect(audit.records[0].meta).toMatchObject({
      action: 'agent_call',
      outcome: 'refused',
      reason: 'MCP_DISABLED',
    });
    // The per-install key was minted in the keychain it was given.
    expect([...store.keys()]).toEqual([
      'personalflow-agent-audit:params-hash-key',
    ]);
    installed!.flush?.();
    await vi.waitFor(() => expect(audit.records).toHaveLength(2));
    expect(audit.records[1].meta.coalesced).toBe(1);

    // Services torn down later: no sink, so the call fails closed before
    // the gate or the tool, and nothing is written.
    tree = null;
    const result = await installed!.call(FULL_CONTEXT, call);
    expect((result as { isError?: boolean }).isError).toBe(true);
    expect(readAgentErrorCode(result)).toBeNull();
    const gateReads = (settings.service.getSetting as ReturnType<typeof vi.fn>)
      .mock.calls.length;
    await installed!.call(FULL_CONTEXT, call);
    expect(settings.service.getSetting).toHaveBeenCalledTimes(gateReads);
    expect(audit.records).toHaveLength(2);
  });

  it('wires onRecorded: one audited call tells Agent Activity once (Story 71.6)', async () => {
    const settings = fakeSettings({ mcp_enabled: false });
    const tree = {
      userSettings: { settingsService: settings.service },
    } as unknown as ElectronServices;
    const onAgentActivityRecorded = vi.fn();
    let installed: AgentLedgerCallHandler | null = null;
    await installAgentDispatcher({
      getElectronServices: () => tree,
      install: (handler) => {
        installed = handler;
      },
      keychain: memoryKeychain().keychain,
      onAgentActivityRecorded,
    });
    await installed!.call(FULL_CONTEXT, { name: 'crm-summary' });
    expect(audit.records).toHaveLength(1);
    expect(onAgentActivityRecorded).toHaveBeenCalledTimes(1);
  });

  it("gates on the live tree's per-host grants (Story 71.3)", async () => {
    const settings = fakeSettings({ mcp_enabled: true });
    const grants = fakeGrants();
    grants.states['claude-code'] = 'revoked';
    const tree = {
      userSettings: { settingsService: settings.service },
      privacy: { agentHostGrantService: grants.service },
    } as unknown as ElectronServices;
    let installed: AgentLedgerCallHandler | null = null;
    await installAgentDispatcher({
      getElectronServices: () => tree,
      install: (handler) => {
        installed = handler;
      },
      keychain: memoryKeychain().keychain,
    });
    const result = await installed!.call(FULL_CONTEXT, { name: 'crm-summary' });
    expect(readAgentErrorCode(result)).toBe('CONSENT_REVOKED');
    expect(grants.service.loadState).toHaveBeenCalledWith('claude-code');
  });

  it('installs the per-host limiter (Story 71.8): a host polling while MCP is off keeps getting MCP_DISABLED', async () => {
    const settings = fakeSettings({ mcp_enabled: false });
    const tree = {
      userSettings: { settingsService: settings.service },
    } as unknown as ElectronServices;
    let installed: AgentLedgerCallHandler | null = null;
    await installAgentDispatcher({
      getElectronServices: () => tree,
      install: (handler) => {
        installed = handler;
      },
      keychain: memoryKeychain().keychain,
    });
    const call = { name: 'crm-summary' };
    // A gate refusal returns its budget unit, so the reason never turns
    // into RATE_LIMITED, on this session or a new one.
    for (let i = 0; i < 65; i += 1) {
      expect(
        readAgentErrorCode(await installed!.call(FULL_CONTEXT, call))
      ).toBe('MCP_DISABLED');
    }
    const reconnected = { ...FULL_CONTEXT, session_id: 'session-2' };
    expect(readAgentErrorCode(await installed!.call(reconnected, call))).toBe(
      'MCP_DISABLED'
    );
    expect(
      audit.records.filter((r) => r.meta.reason === 'RATE_LIMITED')
    ).toHaveLength(0);
  });

  describe('installs the grant response filter on a shared snapshot store (Story 72.4)', () => {
    const ADDRESS = 'alex@acme.example';

    /** Install over a live tree whose one contact has an email address. */
    async function installWith(
      redaction: Partial<ReturnType<typeof fakeGrants>['redaction']>
    ) {
      const settings = fakeSettings({ mcp_enabled: true });
      const grants = fakeGrants();
      Object.assign(grants.redaction, redaction);
      buildPack.mockResolvedValue(
        stubPack(audit.sink, {
          searchService: {
            search: vi.fn(async () => ({
              success: true,
              data: [
                {
                  id: '11111111-1111-4111-8111-111111111111',
                  type: 'Contact',
                  properties: {
                    first_name: 'Alex',
                    emails: [{ address: ADDRESS }],
                  },
                },
              ],
            })),
          },
        } as never)
      );
      const tree = {
        userSettings: { settingsService: settings.service },
        privacy: { agentHostGrantService: grants.service },
      } as unknown as ElectronServices;
      let installed: AgentLedgerCallHandler | null = null;
      await installAgentDispatcher({
        getElectronServices: () => tree,
        install: (handler) => {
          installed = handler;
        },
        keychain: memoryKeychain().keychain,
      });
      return async () => {
        const result = await installed!.call(FULL_CONTEXT, {
          name: 'find-contacts',
          arguments: { query: 'Alex' },
        });
        expect(result._meta).toEqual({ via: 'PersonalFLOW' });
        return {
          text: result.content[0].text,
          body: JSON.parse(result.content[0].text),
        };
      };
    }

    it('a default host gets no email, and the grant (not the strictest fallback) applies', async () => {
      const call = await installWith({
        redacted_fields: ['email', 'phone', 'notes', 'observations'],
      });
      const { text, body } = await call();
      expect(text).not.toContain(ADDRESS);
      expect(body.omitted_fields).toEqual([
        'email',
        'phone',
        'notes',
        'observations',
      ]);
      // A missing snapshot would give Summaries Only (no first_name).
      expect(body.summaries_only).toBe(false);
      expect(body.contacts[0].first_name).toBe('Alex');
    });

    it('a host that redacts nothing receives the email', async () => {
      const call = await installWith({ redacted_fields: [] });
      const { body } = await call();
      expect(body.contacts[0].emails).toEqual([ADDRESS]);
      expect(body.omitted_fields).toEqual([]);
    });

    it('a malformed grant is reported once on logger.warn, without its raw value', async () => {
      const { logger } = await import('../../../../../src/utils/logger');
      const warn = vi.mocked(logger.warn);
      warn.mockClear();
      const call = await installWith({
        redacted_fields: { malformed: 'oops-raw' },
        summaries_only: false,
      });
      const first = await call();
      await call();
      expect(first.body.omitted_fields).toEqual([
        'email',
        'phone',
        'notes',
        'observations',
      ]);
      const lines = warn.mock.calls
        .map((args) => String(args[0]))
        .filter((line) => line.includes('malformed'));
      expect(lines).toHaveLength(1);
      expect(lines[0]).not.toContain('oops-raw');
    });
  });

  it('fails closed when the key cannot be stored', async () => {
    const settings = fakeSettings({ mcp_enabled: true });
    const tree = {
      userSettings: { settingsService: settings.service },
    } as unknown as ElectronServices;
    const { keychain, state } = memoryKeychain();
    state.failSave = true;
    let installed: AgentLedgerCallHandler | null = null;
    await installAgentDispatcher({
      getElectronServices: () => tree,
      install: (handler) => {
        installed = handler;
      },
      keychain,
    });
    const result = await installed!.call(FULL_CONTEXT, { name: 'crm-summary' });
    expect((result as { isError?: boolean }).isError).toBe(true);
    expect(readAgentErrorCode(result)).toBeNull();
    expect(audit.records).toHaveLength(0);
  });

  it('leaves the default handler in place when the pack fails to build', async () => {
    buildPack.mockRejectedValue(new Error('broken'));
    const install = vi.fn();
    expect(
      await installAgentDispatcher({
        getElectronServices: () => ({}) as ElectronServices,
        install,
      })
    ).toBe(false);
    expect(install).not.toHaveBeenCalled();
  });
});
