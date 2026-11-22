// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3 (decision B): the 69.9 switches drive the `legacy-unnamed`
 * grant through `privacyClient`. Group state, the writes each flip makes,
 * disabled-with-note (worded by the master switch) when no legacy grant
 * exists, the refetch when agent access changes, IG1 (End relationships off
 * on a new grant), and the kept keys and aria-labels. Copy comes from the
 * shipped en.json.
 */
import React from 'react';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MCPPermissionToggles from '../../../../../../src/renderer/src/components/settings/panels/MCPPermissionToggles';
import { AGENT_CATALOG } from '../../../../../../src/mcp/catalog';
import { resolveToolMode } from '../../../../../../src/shared/agentSurface/agentHostGrant';
import en from '../../../../../../src/renderer/src/i18n/locales/en.json';

const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;
const permissions = en.settings.integrations.mcp.permissions;

/** A grant as main sends it (snake_case; the client camelCases it). */
function grant(state: string, modes: Record<string, string> = {}) {
  return {
    host_id: 'legacy-unnamed',
    state,
    display_name: null,
    tool_modes: AGENT_CATALOG.map((entry) => ({
      tool: entry.name,
      mode: resolveToolMode(modes, entry.name, entry.class),
      tool_class: entry.class,
    })),
    merge_mode: 'off',
    redacted_fields: [],
    summaries_only: false,
  };
}

function mockGrant(
  initial: ReturnType<typeof grant> | null,
  update?: (params: any) => unknown
) {
  // The stored modes: each successful update merges into them, like main.
  const stored: Record<string, string> = Object.fromEntries(
    (initial?.tool_modes ?? []).map((m) => [m.tool, m.mode])
  );
  const merge = (params: any) => {
    for (const m of params.tool_modes) stored[m.tool] = m.mode;
    return { success: true, data: grant(initial?.state ?? 'enabled', stored) };
  };
  const onUpdate = update ?? merge;
  mockInvoke.mockImplementation(async (channel: string, params?: any) => {
    if (channel === 'kg:privacy:getAgentHostGrant') {
      return initial
        ? { success: true, data: initial }
        : { success: false, error: 'unavailable' };
    }
    if (channel === 'kg:privacy:updateAgentHostGrant') return onUpdate(params);
    return { success: true, data: null };
  });
}

async function renderToggles(agentAccessEnabled = true) {
  let view: ReturnType<typeof render> | undefined;
  await act(async () => {
    view = render(
      <MCPPermissionToggles agentAccessEnabled={agentAccessEnabled} />
    );
  });
  return view!;
}

const toggle = (id: string) => screen.getByTestId(`mcp-allow-${id}-toggle`);

function updateCalls() {
  return mockInvoke.mock.calls.filter(
    ([channel]) => channel === 'kg:privacy:updateAgentHostGrant'
  );
}

describe('MCPPermissionToggles (Story 71.3)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows each switch on when no tool of its group is off', async () => {
    mockGrant(
      grant('enabled', { 'remove-relation': 'off', 'get-contact': 'off' })
    );
    await renderToggles();
    await waitFor(() => expect(toggle('read')).not.toBeDisabled());
    expect(toggle('read')).toHaveAttribute('aria-checked', 'false');
    expect(toggle('write')).toHaveAttribute('aria-checked', 'true');
    expect(toggle('delete')).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByTestId('mcp-permission-no-host')).toBeNull();
  });

  it('keeps the 69.9 keys and aria-labels', async () => {
    mockGrant(grant('enabled'));
    await renderToggles();
    expect(toggle('read')).toHaveAttribute(
      'aria-label',
      permissions.read.label
    );
    expect(toggle('write')).toHaveAttribute(
      'aria-label',
      permissions.write.label
    );
    expect(toggle('delete')).toHaveAttribute(
      'aria-label',
      permissions.delete.label
    );
    expect(permissions.delete.label).toBe('End relationships');
    expect(permissions.delete.description).toMatch(/off by default/);
    expect(permissions.delete.description).not.toMatch(/delete contacts/i);
  });

  it('IG1: End relationships starts off on a new grant; switching it on writes propose', async () => {
    mockGrant(grant('enabled'));
    await renderToggles();
    await waitFor(() => expect(toggle('delete')).not.toBeDisabled());
    expect(toggle('delete')).toHaveAttribute('aria-checked', 'false');
    expect(toggle('write')).toHaveAttribute('aria-checked', 'true');
    await act(async () => {
      fireEvent.click(toggle('delete'));
    });
    expect(updateCalls()[0][1].tool_modes).toEqual([
      { tool: 'remove-relation', mode: 'propose' },
    ]);
    expect(toggle('delete')).toHaveAttribute('aria-checked', 'true');
  });

  it('Write off writes every write and propose-only tool off, as an array, not remove-relation', async () => {
    mockGrant(grant('enabled'));
    await renderToggles();
    await waitFor(() => expect(toggle('write')).not.toBeDisabled());
    await act(async () => {
      fireEvent.click(toggle('write'));
    });
    const [[, params]] = updateCalls();
    expect(params.host_id).toBe('legacy-unnamed');
    expect(Array.isArray(params.tool_modes)).toBe(true);
    const tools = params.tool_modes.map((m: { tool: string }) => m.tool);
    const expected = AGENT_CATALOG.filter(
      (e) => e.class !== 'read' && e.name !== 'remove-relation'
    ).map((e) => e.name);
    expect(tools.sort()).toEqual(expected.sort());
    expect(
      params.tool_modes.every((m: { mode: string }) => m.mode === 'off')
    ).toBe(true);
    expect(toggle('write')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByTestId('mcp-permission-note')).toHaveTextContent(
      permissions.disabledNote
    );
  });

  it('Read on writes every read tool on; End relationships on writes remove-relation propose', async () => {
    const readOff = Object.fromEntries(
      AGENT_CATALOG.filter((e) => e.class === 'read').map((e) => [
        e.name,
        'off',
      ])
    );
    mockGrant(grant('enabled', { ...readOff, 'remove-relation': 'off' }));
    await renderToggles();
    await waitFor(() => expect(toggle('read')).not.toBeDisabled());

    await act(async () => {
      fireEvent.click(toggle('read'));
    });
    const readWrites = updateCalls()[0][1].tool_modes;
    expect(readWrites.every((m: { mode: string }) => m.mode === 'on')).toBe(
      true
    );
    expect(readWrites).toHaveLength(Object.keys(readOff).length);
    expect(screen.getByTestId('mcp-permission-note')).toHaveTextContent(
      permissions.enabledNote
    );

    await act(async () => {
      fireEvent.click(toggle('delete'));
    });
    expect(updateCalls()[1][1].tool_modes).toEqual([
      { tool: 'remove-relation', mode: 'propose' },
    ]);
  });

  it('Read off explains that reading is refused from the next call', async () => {
    mockGrant(grant('enabled'));
    await renderToggles();
    await waitFor(() => expect(toggle('read')).not.toBeDisabled());
    await act(async () => {
      fireEvent.click(toggle('read'));
    });
    expect(screen.getByTestId('mcp-permission-note')).toHaveTextContent(
      permissions.readDisabledNote
    );
  });

  it.each([
    ['no legacy row, agent access off', grant('none'), false, 'noHostNote'],
    ['an unreadable grant, agent access off', null, false, 'noHostNote'],
    [
      'no legacy row, agent access already on',
      grant('none'),
      true,
      'noHostEnabledNote',
    ],
  ] as const)(
    'with %s the switches are disabled, with the matching note',
    async (_label, initial, accessOn, noteKey) => {
      mockGrant(initial);
      await renderToggles(accessOn);
      await waitFor(() =>
        expect(screen.getByTestId('mcp-permission-no-host')).toHaveTextContent(
          permissions[noteKey]
        )
      );
      for (const id of ['read', 'write', 'delete']) {
        expect(toggle(id)).toBeDisabled();
        expect(toggle(id)).toHaveAttribute('aria-checked', 'false');
      }
    }
  );

  it('the "already on" note tells the user to turn agent access off and on again', () => {
    expect(permissions.noHostEnabledNote).toMatch(/off and on again/);
  });

  it('refetches the grant when agent access is turned on, without a remount', async () => {
    mockGrant(grant('none'));
    const view = await renderToggles(false);
    await waitFor(() => expect(toggle('write')).toBeDisabled());

    // Turning agent access on creates the legacy grant (settings handler).
    mockGrant(grant('enabled'));
    await act(async () => {
      view.rerender(<MCPPermissionToggles agentAccessEnabled />);
    });
    await waitFor(() => expect(toggle('write')).not.toBeDisabled());
    expect(toggle('write')).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByTestId('mcp-permission-no-host')).toBeNull();
    const reads = mockInvoke.mock.calls.filter(
      ([channel]) => channel === 'kg:privacy:getAgentHostGrant'
    );
    expect(reads).toHaveLength(2);
  });

  it('a pending or revoked legacy grant can still be configured', async () => {
    mockGrant(grant('revoked'));
    await renderToggles();
    await waitFor(() => expect(toggle('write')).not.toBeDisabled());
  });

  it('leaves the switch unchanged and says so when the write fails', async () => {
    mockGrant(grant('enabled', { 'remove-relation': 'propose' }), () => ({
      success: false,
      error: 'nope',
    }));
    await renderToggles();
    await waitFor(() => expect(toggle('delete')).not.toBeDisabled());
    await act(async () => {
      fireEvent.click(toggle('delete'));
    });
    expect(toggle('delete')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('mcp-permission-note')).toHaveTextContent(
      permissions.updateFailed
    );
  });
});
