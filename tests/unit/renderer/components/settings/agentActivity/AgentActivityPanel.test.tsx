// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 71.6 — the Agent Activity panel against the IPC bridge: the list,
 * the chips (server-side filter), coalesced rows, "what did the agent see",
 * the weekly counter, the inline revoke (71.4 path), live refresh and the
 * empty / error states. Real i18n (en), real hooks; only `window.kg` is
 * stubbed.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import AgentActivityPanel from '../../../../../../src/renderer/src/components/settings/agentActivity/AgentActivityPanel';
import { AGENT_ACTIVITY_RECORDED_EVENT } from '../../../../../../src/shared/ipcChannelAllowlist';
import en from '../../../../../../src/renderer/src/i18n/locales/en.json';

type Callback = (data?: unknown) => void;
type Invoke = (channel: string, params?: any) => Promise<unknown>;

const mockInvoke = window.kg.invoke as unknown as ReturnType<typeof vi.fn>;
const mockGetBatch = window.kg.entity.getBatch as unknown as ReturnType<
  typeof vi.fn
>;

const ID1 = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const ID3 = '33333333-3333-4333-8333-333333333333';

function call(overrides: Record<string, unknown>) {
  return {
    id: 'a-x',
    at: '2026-11-25T10:00:00.000Z',
    host_id: 'claude-code',
    session_id: 's-1',
    tool: 'find-contacts',
    outcome: 'succeeded',
    reason: null,
    entity_ids_returned: [],
    coalesced: null,
    ...overrides,
  };
}

const ENTRIES = [
  call({ id: 'a-3', entity_ids_returned: [ID1, ID2, ID3] }),
  call({
    id: 'a-2',
    host_id: 'cursor',
    tool: 'add-contact',
    outcome: 'refused',
    reason: 'TOOL_OFF',
  }),
  call({
    id: 'a-1',
    host_id: 'cursor',
    tool: null,
    session_id: null,
    outcome: 'refused',
    reason: 'RATE_LIMITED',
    coalesced: 7,
  }),
];

const GRANTS = [
  {
    host_id: 'claude-code',
    state: 'enabled',
    display_name: null,
    tool_modes: [],
    merge_mode: 'off',
    redacted_fields: [],
    summaries_only: false,
  },
  {
    host_id: 'cursor',
    state: 'revoked',
    display_name: null,
    tool_modes: [],
    merge_mode: 'off',
    redacted_fields: [],
    summaries_only: false,
  },
];

let listeners: Map<string, Callback>;
let activity: (params: any) => unknown;
let counter: () => unknown;
let revoke: (params?: any) => unknown;
/** The grants main lists now (a committed revoke changes them). */
let grants: typeof GRANTS;

function wire(): void {
  (
    mockInvoke as unknown as { mockImplementation: (fn: Invoke) => void }
  ).mockImplementation(async (channel: string, params?: any) => {
    switch (channel) {
      case 'kg:privacy:getAgentActivity':
        return activity(params);
      case 'kg:privacy:getAgentActivityCounter':
        return counter();
      case 'kg:privacy:listAgentHostGrants':
        return { success: true, data: grants };
      case 'kg:settings:revokeAssistant':
        return revoke(params);
      default:
        return { success: true, data: null };
    }
  });
}

async function renderPanel() {
  await act(async () => {
    render(<AgentActivityPanel />);
  });
  await screen.findByTestId('agent-activity-entries');
}

const aa = en.agentActivity;

describe('AgentActivityPanel (Story 71.6)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listeners = new Map();
    vi.mocked(window.kg.on).mockImplementation(
      (channel: string, cb: Callback) => {
        listeners.set(channel, cb);
        return () => listeners.delete(channel);
      }
    );
    activity = () => ({
      success: true,
      data: { entries: ENTRIES, total: 3, limit: 50, offset: 0 },
    });
    counter = () => ({
      success: true,
      data: {
        questions_answered: 5,
        proposals_made: 2,
        cloud_host_enabled: true,
        since: 'x',
      },
    });
    grants = GRANTS;
    // Story 92.8: the revoke answers codes; the panel re-reads the grants.
    revoke = (params) => {
      grants = grants.map((g) =>
        g.host_id === params.host_id ? { ...g, state: 'revoked' } : g
      );
      return {
        success: true,
        data: {
          consent: { status: 'revoked', outcome: 'revoked' },
          removal: {
            host_id: params.host_id,
            server: { status: 'manual', reason: 'no_row', path: null },
            skills: { status: 'skipped' },
          },
        },
      };
    };
    mockGetBatch.mockResolvedValue({ success: true, data: [] });
    wire();
  });

  afterEach(() => vi.useRealTimers());

  it('lists agent calls newest first as sentences, keyed on the audit id', async () => {
    await renderPanel();
    const rows = within(
      screen.getByTestId('agent-activity-entries')
    ).getAllByRole('button');
    expect(rows.map((row) => row.getAttribute('data-testid'))).toEqual([
      'agent-activity-entry-a-3',
      'agent-activity-entry-a-2',
      'agent-activity-entry-a-1',
    ]);
    expect(screen.getByTestId('agent-activity-sentence-a-3')).toHaveTextContent(
      'Claude Code read 3 contacts matching a search.'
    );
    expect(screen.getByTestId('agent-activity-sentence-a-2')).toHaveTextContent(
      'Cursor was refused: this tool is off.'
    );
    expect(mockInvoke).toHaveBeenCalledWith('kg:privacy:getAgentActivity', {
      filters: {},
      pagination: { limit: 50, offset: 0 },
    });
  });

  it('a coalesced row names how many calls it stands for', async () => {
    await renderPanel();
    expect(screen.getByTestId('agent-activity-sentence-a-1')).toHaveTextContent(
      'Cursor was refused 7 times: it made too many calls.'
    );
  });

  it('host and outcome chips filter on the server and show the pressed state', async () => {
    await renderPanel();
    activity = () => ({
      success: true,
      data: { entries: [ENTRIES[1]], total: 1, limit: 50, offset: 0 },
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-chip-host-cursor'));
    });
    await act(async () => {
      fireEvent.click(
        screen.getByTestId('agent-activity-chip-outcome-refused')
      );
    });
    expect(mockInvoke).toHaveBeenLastCalledWith('kg:privacy:getAgentActivity', {
      filters: { host_id: 'cursor', outcome: 'refused' },
      pagination: { limit: 50, offset: 0 },
    });
    expect(
      screen.getByTestId('agent-activity-chip-outcome-refused')
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByTestId('agent-activity-chip-outcome-all')
    ).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() =>
      expect(
        screen.queryByTestId('agent-activity-entry-a-3')
      ).not.toBeInTheDocument()
    );
  });

  it('what did the agent see: names now, and "no longer exists" for a deleted record', async () => {
    mockGetBatch.mockResolvedValue({
      success: true,
      data: [
        { id: ID1, entityType: 'Contact', displayName: 'Ann Lee' },
        { id: ID3, entityType: 'Company', name: 'Acme' },
      ],
    });
    await renderPanel();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-entry-a-3'));
    });
    const detail = within(screen.getByTestId('agent-activity-detail'));
    await waitFor(() =>
      expect(
        detail.getByTestId(`agent-activity-seen-${ID1}`)
      ).toHaveTextContent('Ann Lee')
    );
    expect(detail.getByTestId(`agent-activity-seen-${ID2}`)).toHaveTextContent(
      aa.detail.noLongerExists
    );
    expect(detail.getByTestId(`agent-activity-seen-${ID3}`)).toHaveTextContent(
      'Acme'
    );
    expect(mockGetBatch).toHaveBeenCalledWith({ ids: [ID1, ID2, ID3] });
    expect(screen.getByTestId('agent-activity-entry-a-3')).toHaveAttribute(
      'aria-current',
      'true'
    );
  });

  it('a failed batch read shows its error in the pane; the list is unaffected', async () => {
    mockGetBatch.mockResolvedValue({ success: false, error: 'nope' });
    await renderPanel();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-entry-a-3'));
    });
    expect(
      await screen.findByTestId('agent-activity-seen-error')
    ).toHaveTextContent(aa.detail.loadFailed);
    expect(screen.getByTestId('agent-activity-entries')).toBeInTheDocument();
  });

  it('a refused call returned nothing and reads nothing', async () => {
    await renderPanel();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-entry-a-2'));
    });
    expect(screen.getByTestId('agent-activity-seen-nothing')).toHaveTextContent(
      aa.detail.nothingReturned
    );
    expect(mockGetBatch).not.toHaveBeenCalled();
  });

  it('the weekly counter: questions, proposals and whether a cloud host is enabled', async () => {
    await renderPanel();
    expect(
      screen.getByTestId('agent-activity-counter-questions')
    ).toHaveTextContent('5');
    expect(
      screen.getByTestId('agent-activity-counter-proposals')
    ).toHaveTextContent('2');
    expect(
      screen.getByTestId('agent-activity-counter-cloud')
    ).toHaveTextContent(aa.counter.yes);
  });

  it('a failed counter read hides the counter only', async () => {
    counter = () => ({ success: false, error: 'x' });
    await renderPanel();
    expect(
      screen.queryByTestId('agent-activity-counter')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('agent-activity-entry-a-3')).toBeInTheDocument();
  });

  it('inline revoke: offered for an enabled host only, behind a confirmation, through the 92.8 channel', async () => {
    await renderPanel();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-entry-a-2'));
    });
    expect(
      screen.queryByTestId('agent-activity-revoke')
    ).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-entry-a-3'));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-revoke'));
    });
    expect(screen.getByTestId('agent-host-revoke-dialog')).toBeInTheDocument();
    expect(mockInvoke).not.toHaveBeenCalledWith(
      'kg:settings:revokeAssistant',
      expect.anything()
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-revoke-confirm'));
    });
    // Story 92.8: the same channel as the matrix (grant, then the entry).
    expect(mockInvoke).toHaveBeenCalledWith('kg:settings:revokeAssistant', {
      host_id: 'claude-code',
    });
    expect(
      await screen.findByTestId('agent-activity-revoke-note')
    ).toHaveTextContent('Claude Code is revoked from its next call.');
    expect(
      screen.queryByTestId('agent-activity-revoke')
    ).not.toBeInTheDocument();
  });

  it('a refused revoke shows error text and the host stays enabled', async () => {
    // A refused revoke still answers success, with a failed consent.
    revoke = () => ({
      success: true,
      data: { consent: { status: 'failed' }, removal: null },
    });
    await renderPanel();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-entry-a-3'));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-revoke'));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-revoke-confirm'));
    });
    const note = await screen.findByTestId('agent-activity-revoke-note');
    expect(note).toHaveTextContent(
      'Could not revoke Claude Code. It is still enabled.'
    );
    expect(note).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('agent-activity-revoke')).toBeInTheDocument();
  });

  function recorded() {
    listeners.get(AGENT_ACTIVITY_RECORDED_EVENT)?.();
  }

  function readsOf(channel: string, from: number) {
    return mockInvoke.mock.calls
      .slice(from)
      .filter(([called]) => called === channel).length;
  }

  it('live: a refusal written while open appears within a second, without polling', async () => {
    await renderPanel();
    vi.useFakeTimers();
    const fresh = call({
      id: 'a-4',
      host_id: 'cursor',
      outcome: 'refused',
      reason: 'CONSENT_REVOKED',
    });
    activity = () => ({
      success: true,
      data: { entries: [fresh, ...ENTRIES], total: 4, limit: 50, offset: 0 },
    });
    const before = mockInvoke.mock.calls.length;
    await act(async () => {
      recorded();
      recorded();
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByTestId('agent-activity-sentence-a-4')).toHaveTextContent(
      'Cursor was refused: you revoked it.'
    );
    expect(readsOf('kg:privacy:getAgentActivity', before)).toBe(1);
    // No polling: nothing more without new events.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(readsOf('kg:privacy:getAgentActivity', before)).toBe(1);
  });

  it('live: a sustained burst reloads at most once per second', async () => {
    await renderPanel();
    vi.useFakeTimers();
    const before = mockInvoke.mock.calls.length;
    // 5 s of events every 100 ms; one act per tick so React renders between.
    for (let tick = 0; tick < 50; tick += 1) {
      await act(async () => {
        recorded();
        await vi.advanceTimersByTimeAsync(100);
      });
    }
    const listReads = readsOf('kg:privacy:getAgentActivity', before);
    expect(listReads).toBeLessThanOrEqual(5);
    expect(listReads).toBeGreaterThanOrEqual(4);
    expect(
      readsOf('kg:privacy:getAgentActivityCounter', before)
    ).toBeLessThanOrEqual(5);
  });

  it('live: a later page is left alone; the first page reloads', async () => {
    activity = (params: any) => ({
      success: true,
      data: {
        entries: ENTRIES,
        total: 120,
        limit: 50,
        offset: params.pagination.offset,
      },
    });
    await renderPanel();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-next'));
    });
    vi.useFakeTimers();
    const before = mockInvoke.mock.calls.length;
    await act(async () => {
      recorded();
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(readsOf('kg:privacy:getAgentActivity', before)).toBe(0);
    // The counter still follows.
    expect(readsOf('kg:privacy:getAgentActivityCounter', before)).toBe(1);
    vi.useRealTimers();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-prev'));
    });
    expect(mockInvoke).toHaveBeenLastCalledWith('kg:privacy:getAgentActivity', {
      filters: {},
      pagination: { limit: 50, offset: 0 },
    });
    expect(readsOf('kg:privacy:getAgentActivity', before)).toBe(1);
  });

  it('the detail pane stays open when its row leaves the page', async () => {
    await renderPanel();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-entry-a-2'));
    });
    activity = () => ({
      success: true,
      data: { entries: [ENTRIES[0]], total: 1, limit: 50, offset: 0 },
    });
    await act(async () => {
      fireEvent.click(
        screen.getByTestId('agent-activity-chip-outcome-succeeded')
      );
    });
    await waitFor(() =>
      expect(
        screen.queryByTestId('agent-activity-entry-a-2')
      ).not.toBeInTheDocument()
    );
    expect(screen.getByTestId('agent-activity-detail')).toHaveTextContent(
      'Cursor was refused: this tool is off.'
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-detail-close'));
    });
    expect(
      screen.queryByTestId('agent-activity-detail')
    ).not.toBeInTheDocument();
  });

  it('a successful revoke reloads the weekly counter', async () => {
    await renderPanel();
    counter = () => ({
      success: true,
      data: {
        questions_answered: 5,
        proposals_made: 2,
        cloud_host_enabled: false,
        since: 'x',
      },
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-entry-a-3'));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-revoke'));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-revoke-confirm'));
    });
    await waitFor(() =>
      expect(
        screen.getByTestId('agent-activity-counter-cloud')
      ).toHaveTextContent(aa.counter.no)
    );
  });

  it('a new host whose first call lands while open gets a filter chip', async () => {
    await renderPanel();
    expect(
      screen.queryByTestId('agent-activity-chip-host-codex-cli')
    ).not.toBeInTheDocument();
    GRANTS.push({ ...GRANTS[1], host_id: 'codex-cli', state: 'pending' });
    try {
      vi.useFakeTimers();
      await act(async () => {
        recorded();
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(
        screen.getByTestId('agent-activity-chip-host-codex-cli')
      ).toBeInTheDocument();
    } finally {
      GRANTS.pop();
    }
  });

  it('empty: no agent calls', async () => {
    activity = () => ({
      success: true,
      data: { entries: [], total: 0, limit: 50, offset: 0 },
    });
    await act(async () => {
      render(<AgentActivityPanel />);
    });
    expect(await screen.findByTestId('agent-activity-empty')).toHaveTextContent(
      aa.empty
    );
  });

  it('an IPC error shows error text with Retry', async () => {
    activity = () => ({ success: false, error: 'Service down' });
    await act(async () => {
      render(<AgentActivityPanel />);
    });
    expect(await screen.findByTestId('agent-activity-error')).toHaveTextContent(
      'Service down'
    );
    activity = () => ({
      success: true,
      data: { entries: ENTRIES, total: 3, limit: 50, offset: 0 },
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-retry'));
    });
    expect(
      await screen.findByTestId('agent-activity-entry-a-3')
    ).toBeInTheDocument();
  });

  it('pages with Previous / Next', async () => {
    activity = (params: any) => ({
      success: true,
      data: {
        entries: ENTRIES,
        total: 120,
        limit: 50,
        offset: params.pagination.offset,
      },
    });
    await renderPanel();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-next'));
    });
    expect(mockInvoke).toHaveBeenLastCalledWith('kg:privacy:getAgentActivity', {
      filters: {},
      pagination: { limit: 50, offset: 50 },
    });
  });
});
