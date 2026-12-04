// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3: the ledger's per-call gate. Every matrix row of the ledger
 * path: order `mcp_enabled` → host grant → tool mode → profile, the pending
 * grant for an unknown host, cache invalidation on a grant change, two-host
 * isolation, and fail-closed throws.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { createHostGrantGate } from '../../../../../src/electron/main/agentDispatcher/hostGrantGate';
import { createHostGrantSnapshots } from '../../../../../src/electron/main/agentDispatcher/hostGrantSnapshots';
import type { AgentCallGate } from '../../../../../src/electron/main/agentDispatcher/dispatcherSeams';
import { getCatalogEntry } from '../../../../../src/mcp/catalog';
import {
  END_RELATION_OFF_MESSAGE,
  LEGACY_HOST_NO_GRANT_MESSAGE,
} from '../../../../../src/mcp/hostGrantMessages';
import { readAgentErrorCode } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import { FULL_CONTEXT, fakeGrants, fakeSettings } from './dispatcherTestKit';

const AT = { ...FULL_CONTEXT, at: '2026-11-19T10:00:00.000Z' };
const FIND = getCatalogEntry('find-contacts');

describe('createHostGrantGate', () => {
  let settings: ReturnType<typeof fakeSettings>;
  let grants: ReturnType<typeof fakeGrants>;
  let gate: AgentCallGate;

  beforeEach(() => {
    settings = fakeSettings({ mcp_enabled: true });
    grants = fakeGrants();
    gate = createHostGrantGate({
      getSettingsService: () => settings.service,
      getGrantService: () => grants.service as any,
    });
  });

  const code = async (ctx = AT, entry = FIND) =>
    readAgentErrorCode(await gate.check(ctx, entry));

  it('an enabled host with the tool on runs (null)', async () => {
    expect(await gate.check(AT, FIND)).toBeNull();
  });

  it('remembers the admitted snapshot for the call, and only for an admitted call (72.4)', async () => {
    const snapshots = createHostGrantSnapshots();
    gate = createHostGrantGate({
      getSettingsService: () => settings.service,
      getGrantService: () => grants.service as any,
      snapshots,
    });
    const admitted = { ...AT };
    expect(await gate.check(admitted, FIND)).toBeNull();
    expect(snapshots.forCall(admitted)).toMatchObject({
      state: 'enabled',
      row: { host_id: 'claude-code' },
    });
    grants.modes['find-contacts'] = 'off';
    grants.change('claude-code');
    const refused = { ...AT };
    expect(await code(refused)).toBe('TOOL_OFF');
    expect(snapshots.forCall(refused)).toBeUndefined();
  });

  it('admittedMode reads the mode from the snapshot the call was admitted with (Story 77.4)', async () => {
    const ADD = getCatalogEntry('add-contact');
    const call = { ...AT };
    expect(gate.admittedMode?.(call, ADD)).toBeUndefined();
    expect(await gate.check(call, ADD)).toBeNull();
    expect(gate.admittedMode?.(call, ADD)).toBe('propose');
    expect(gate.admittedMode?.(call, FIND)).toBe('on');

    grants.modes['add-contact'] = 'direct';
    grants.change('claude-code');
    const next = { ...AT };
    expect(await gate.check(next, ADD)).toBeNull();
    expect(gate.admittedMode?.(next, ADD)).toBe('direct');

    // A refused call has no admitted mode.
    grants.modes['add-contact'] = 'off';
    grants.change('claude-code');
    const refused = { ...AT };
    expect(await code(refused, ADD)).toBe('TOOL_OFF');
    expect(gate.admittedMode?.(refused, ADD)).toBeUndefined();
  });

  it('remembers the decided grant state for every call it read a grant for (71.9)', async () => {
    const snapshots = createHostGrantSnapshots();
    gate = createHostGrantGate({
      getSettingsService: () => settings.service,
      getGrantService: () => grants.service as any,
      snapshots,
    });
    const decided = async (
      host: (typeof AT)['host_id'],
      state: 'none' | 'pending' | 'enabled' | 'revoked'
    ) => {
      grants.states[host] = state;
      const ctx = { ...AT, host_id: host };
      await gate.check(ctx, FIND);
      return snapshots.decisionFor(ctx);
    };
    expect(await decided('claude-code', 'enabled')).toBe('enabled');
    expect(await decided('cursor', 'pending')).toBe('pending');
    // An unknown host is made pending on first contact.
    expect(await decided('codex-cli', 'none')).toBe('pending');
    expect(await decided('legacy-unnamed', 'none')).toBe('none');
    expect(await decided('goose', 'revoked')).toBe('revoked');
    // A refusal after the grant (TOOL_OFF) still carries the enabled state.
    grants.modes['find-contacts'] = 'off';
    grants.change('claude-code');
    const toolOff = { ...AT };
    expect(await code(toolOff)).toBe('TOOL_OFF');
    expect(snapshots.decisionFor(toolOff)).toBe('enabled');
    // Agent access off: no grant read, no decision.
    settings.values.mcp_enabled = false;
    const off = { ...AT };
    expect(await code(off)).toBe('MCP_DISABLED');
    expect(snapshots.decisionFor(off)).toBeUndefined();
  });

  it('agent access off or unreadable: MCP_DISABLED and no grant is read', async () => {
    settings.values.mcp_enabled = false;
    expect(await code()).toBe('MCP_DISABLED');
    settings.values.mcp_enabled = true;
    settings.state.unreadable = true;
    expect(await code()).toBe('MCP_DISABLED');
    expect(grants.service.loadState).not.toHaveBeenCalled();
  });

  it('no settings service: MCP_DISABLED', async () => {
    gate = createHostGrantGate({
      getSettingsService: () => null,
      getGrantService: () => grants.service as any,
    });
    expect(await code()).toBe('MCP_DISABLED');
  });

  it('first call from a new host: a pending row is created, HOST_NOT_ENABLED', async () => {
    grants.states['codex-cli'] = 'none';
    const ctx = { ...AT, host_id: 'codex-cli' as const };
    expect(await code(ctx)).toBe('HOST_NOT_ENABLED');
    expect(grants.ensured).toEqual(['codex-cli']);
  });

  it('legacy-unnamed with no grant: HOST_NOT_ENABLED with the off-and-on remedy, and no pending row', async () => {
    grants.states['legacy-unnamed'] = 'none';
    const ctx = { ...AT, host_id: 'legacy-unnamed' as const };
    const result = await gate.check(ctx, FIND);
    expect(readAgentErrorCode(result)).toBe('HOST_NOT_ENABLED');
    expect(JSON.stringify(result)).toContain(
      JSON.stringify(LEGACY_HOST_NO_GRANT_MESSAGE).slice(1, -1)
    );
    expect(grants.service.ensurePendingGrant).not.toHaveBeenCalled();
    expect(grants.ensured).toEqual([]);
  });

  it('a pending host: HOST_NOT_ENABLED, and no second row', async () => {
    grants.states['claude-code'] = 'pending';
    expect(await code()).toBe('HOST_NOT_ENABLED');
    expect(await code()).toBe('HOST_NOT_ENABLED');
    expect(grants.service.ensurePendingGrant).not.toHaveBeenCalled();
  });

  it('a revoked host: CONSENT_REVOKED', async () => {
    grants.states['claude-code'] = 'revoked';
    expect(await code()).toBe('CONSENT_REVOKED');
  });

  it('a tool whose mode is off: TOOL_OFF (remove-relation names ending relationships)', async () => {
    grants.modes['find-contacts'] = 'off';
    expect(await code()).toBe('TOOL_OFF');
    grants.modes['remove-relation'] = 'off';
    const refused = await gate.check(AT, getCatalogEntry('remove-relation'));
    expect(readAgentErrorCode(refused)).toBe('TOOL_OFF');
    expect(refused?.content[0].text).toContain(
      JSON.stringify(END_RELATION_OFF_MESSAGE).slice(1, -1)
    );
  });

  it('a stored value that is not a mode of the class is off (fail closed)', async () => {
    grants.modes['find-contacts'] = 'propose';
    expect(await code()).toBe('TOOL_OFF');
  });

  it('a tool outside the session profile: NOT_AVAILABLE_TO_HOSTS, after the grant', async () => {
    expect(await code({ ...AT, profile: 'slim' })).toBe(
      'NOT_AVAILABLE_TO_HOSTS'
    );
    grants.modes['find-contacts'] = 'off';
    expect(await code({ ...AT, profile: 'slim' })).toBe('TOOL_OFF');
  });

  it('caches the grant and follows a change made in the app on the next call', async () => {
    expect(await gate.check(AT, FIND)).toBeNull();
    expect(await gate.check(AT, FIND)).toBeNull();
    expect(grants.service.loadState).toHaveBeenCalledTimes(1);

    grants.states['claude-code'] = 'revoked';
    expect(await code()).toBeNull(); // still cached: no change event yet
    grants.change('claude-code');
    expect(await code()).toBe('CONSENT_REVOKED');
    expect(grants.service.loadState).toHaveBeenCalledTimes(2);
  });

  it('does not cache a load that straddled a grant change', async () => {
    let release: () => void = () => {};
    grants.service.loadState.mockImplementationOnce(
      async () =>
        new Promise((resolve) => {
          release = () =>
            resolve({ state: 'enabled', row: { tool_modes: {} } } as any);
        })
    );
    const first = gate.check(AT, FIND);
    await vi.waitFor(() => expect(grants.service.onChange).toHaveBeenCalled());
    grants.states['claude-code'] = 'revoked';
    grants.change('claude-code');
    release();
    expect(await first).toBeNull();
    expect(await code()).toBe('CONSENT_REVOKED');
  });

  it('two hosts: one revoked is refused, the other runs', async () => {
    grants.states.cursor = 'revoked';
    expect(await code({ ...AT, host_id: 'cursor' })).toBe('CONSENT_REVOKED');
    expect(await code({ ...AT, host_id: 'claude-code' })).toBeNull();
  });

  it('a new grant refuses remove-relation TOOL_OFF (IG1); the switch turns it on', async () => {
    const remove = getCatalogEntry('remove-relation');
    expect(readAgentErrorCode(await gate.check(AT, remove))).toBe('TOOL_OFF');
    grants.modes['remove-relation'] = 'propose';
    expect(await gate.check(AT, remove)).toBeNull();
  });

  it('unsubscribes from a replaced grant service', async () => {
    const first = fakeGrants();
    const second = fakeGrants();
    let current = first;
    gate = createHostGrantGate({
      getSettingsService: () => settings.service,
      getGrantService: () => current.service as any,
    });
    await gate.check(AT, FIND);
    expect(first.listenerCount()).toBe(1);

    current = second;
    await gate.check(AT, FIND);
    expect(first.listenerCount()).toBe(0);
    expect(second.listenerCount()).toBe(1);

    // A change on the replaced service no longer clears the live cache.
    await gate.check(AT, FIND);
    first.change('claude-code');
    await gate.check(AT, FIND);
    expect(second.service.loadState).toHaveBeenCalledTimes(1);
  });

  it('an unreadable grant store throws (the dispatcher fails closed)', async () => {
    grants.state.unreadable = true;
    await expect(gate.check(AT, FIND)).rejects.toThrow(/unreadable/);
  });

  it('no grant service throws (fail closed)', async () => {
    gate = createHostGrantGate({
      getSettingsService: () => settings.service,
      getGrantService: () => null,
    });
    await expect(gate.check(AT, FIND)).rejects.toThrow(/unavailable/);
  });

  it('a failed pending-row write throws', async () => {
    grants.states['codex-cli'] = 'none';
    grants.service.ensurePendingGrant.mockRejectedValueOnce(new Error('db'));
    await expect(
      gate.check({ ...AT, host_id: 'codex-cli' }, FIND)
    ).rejects.toThrow('db');
  });
});
