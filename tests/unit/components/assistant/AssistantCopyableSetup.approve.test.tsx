// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.7: the copyable setup's live status. It follows the watched
 * host's grant through each state, re-reads on `app:agent-host-grants-changed`
 * and announces each change once. Approve → approval-mode dialog →
 * `kg:settings:approveAssistant` → focus on the status. A failure keeps the
 * status and focuses its line; Cancel writes nothing and returns focus to
 * Approve. Only the IPC bridge is mocked.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import { AssistantCopyableSetup } from '../../../../src/renderer/src/components/assistant/AssistantCopyableSetup';
import type { AssistantEntry } from '../../../../src/renderer/src/components/assistant/assistantEntries';
import { AGENT_HOST_GRANTS_CHANGED_EVENT } from '../../../../src/shared/ipcChannelAllowlist';
import en from '../../../../src/renderer/src/i18n/locales/en.json';

const copy = en.onboarding.assistant;
const status = copy.copyable.status;
const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;

type Callback = (...args: unknown[]) => void;
let listeners: Map<string, Callback>;
let grantState: string | null;
let mcpEnabled: boolean;
let approveResponse: unknown;

const other: AssistantEntry = {
  id: 'other',
  hostId: null,
  labelHostId: null,
  isOther: true,
  status: 'notVerified',
  untested: true,
  isManual: false,
  route: 'copyableSetup',
};

const chatgpt: AssistantEntry = {
  id: 'codex-cli',
  hostId: 'codex-cli',
  labelHostId: 'chatgpt-desktop',
  isOther: false,
  status: 'manualSetup',
  untested: false,
  isManual: true,
  route: 'copyableSetup',
};

function grantRow(hostId: string, state: string) {
  return {
    host_id: hostId,
    state,
    display_name: null,
    tool_modes: [],
    merge_mode: 'off',
    redacted_fields: [],
    summaries_only: false,
  };
}

function wire(watched: string) {
  mockInvoke.mockImplementation(async (channel: string) => {
    switch (channel) {
      case 'kg:settings:getDatabaseInfo':
        return {
          success: true,
          data: {
            database_path: '/db.sqlite',
            mcp_other_snippet: 'OTHER_JSON',
            mcp_codex_snippet: 'CODEX',
            mcp_skill_install_command: 'INSTALL',
          },
        };
      case 'kg:privacy:listAgentHostGrants':
        return {
          success: true,
          data: grantState ? [grantRow(watched, grantState)] : [],
        };
      case 'kg:settings:get':
        return { success: true, data: mcpEnabled };
      case 'kg:settings:approveAssistant':
        return approveResponse;
      default:
        return { success: true, data: null };
    }
  });
}

function callsTo(channel: string) {
  return mockInvoke.mock.calls.filter(([called]) => called === channel);
}

function changed() {
  listeners.get(AGENT_HOST_GRANTS_CHANGED_EVENT)?.();
}

const statusLine = () => screen.getByTestId('assistant-copyable-status');
const announced = () =>
  screen.getByTestId('assistant-copyable-status-announce').textContent;

async function expectState(state: string) {
  await waitFor(() =>
    expect(statusLine()).toHaveAttribute('data-state', state)
  );
}

function renderSetup(entry: AssistantEntry, name: string) {
  const onSettled = vi.fn();
  render(
    <AssistantCopyableSetup
      entry={entry}
      name={name}
      onBackToList={vi.fn()}
      onSettled={onSettled}
    />
  );
  return { onSettled };
}

describe('AssistantCopyableSetup — live approval status (Story 92.7)', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    listeners = new Map();
    vi.mocked(window.kg.on).mockImplementation(
      (channel: string, cb: Callback) => {
        listeners.set(channel, cb);
        return () => listeners.delete(channel);
      }
    );
    grantState = null;
    mcpEnabled = true;
    approveResponse = {
      success: true,
      data: {
        consent: { status: 'granted', outcome: 'created' },
        access: { status: 'already_on' },
      },
    };
    wire('other-assistant');
  });

  it('each state: none, pending + Approve, enabled, revoked + hint (no Approve)', async () => {
    renderSetup(other, 'Other assistant');
    await expectState('none');
    expect(statusLine().textContent).toBe(status.notConnectedYet);
    expect(screen.queryByTestId('assistant-copyable-approve')).toBeNull();

    grantState = 'pending';
    changed();
    await expectState('pending');
    expect(statusLine().textContent).toBe(status.needsApproval);
    expect(
      screen.getByRole('button', {
        name: status.approveLabel.replace('{{name}}', 'Other assistant'),
      })
    ).toBeTruthy();

    grantState = 'enabled';
    changed();
    await expectState('enabled');
    expect(statusLine().textContent).toBe(status.connected);
    expect(screen.queryByTestId('assistant-copyable-approve')).toBeNull();

    grantState = 'revoked';
    changed();
    await expectState('revoked');
    expect(statusLine().textContent).toBe(status.ignored);
    expect(
      screen.getByTestId('assistant-copyable-ignored-hint').textContent
    ).toBe(status.ignoredHint);
    expect(screen.queryByTestId('assistant-copyable-approve')).toBeNull();
    // Reads only: nothing was written.
    expect(callsTo('kg:settings:approveAssistant')).toEqual([]);
  });

  it('announces each state change once, never the first read or a same-state re-read', async () => {
    renderSetup(other, 'Other assistant');
    await expectState('none');
    expect(announced()).toBe('');

    grantState = 'pending';
    changed();
    await expectState('pending');
    // The announcement is set in an effect one render after the state: wait for it.
    await waitFor(() => expect(announced()).toBe(status.needsApproval));
    const reads = callsTo('kg:privacy:listAgentHostGrants').length;

    // A re-read with the same state announces nothing new.
    changed();
    await waitFor(() =>
      expect(callsTo('kg:privacy:listAgentHostGrants')).toHaveLength(reads + 1)
    );
    expect(announced()).toBe(status.needsApproval);
    expect(
      screen.getByTestId('assistant-copyable-status-announce')
    ).toHaveAttribute('aria-live', 'polite');
  });

  it('the event triggers a re-read of the watched host', async () => {
    renderSetup(other, 'Other assistant');
    await expectState('none');
    const before = callsTo('kg:privacy:listAgentHostGrants').length;
    changed();
    await waitFor(() =>
      expect(callsTo('kg:privacy:listAgentHostGrants')).toHaveLength(before + 1)
    );
  });

  it('Approve → approval dialog → approveAssistant → Connected, focus on the status', async () => {
    grantState = 'pending';
    const { onSettled } = renderSetup(other, 'Other assistant');
    await expectState('pending');

    fireEvent.click(screen.getByTestId('assistant-copyable-approve'));
    const dialog = await screen.findByRole('alertdialog', {
      name: copy.approve.title.replace('{{name}}', 'Other assistant'),
    });
    expect(dialog).toHaveAttribute('data-mode', 'approve');
    const items = Array.from(dialog.querySelectorAll('li')).map((li) =>
      li.getAttribute('data-item')
    );
    expect(items).toEqual(['rights', 'notTested']);

    grantState = 'enabled';
    fireEvent.click(screen.getByRole('button', { name: copy.approve.confirm }));

    await waitFor(() =>
      expect(callsTo('kg:settings:approveAssistant')).toHaveLength(1)
    );
    expect(callsTo('kg:settings:approveAssistant')[0][1]).toEqual({
      host_id: 'other-assistant',
    });
    await expectState('enabled');
    await waitFor(() => expect(document.activeElement).toBe(statusLine()));
    expect(statusLine()).toHaveAttribute('tabindex', '-1');
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByTestId('assistant-copyable-approve-failed')
    ).toBeNull();
    // No config write, no direct consent or settings write.
    expect(callsTo('kg:settings:registerAssistant')).toEqual([]);
    expect(callsTo('kg:settings:update')).toEqual([]);
    expect(callsTo('kg:privacy:grantConsent')).toEqual([]);
  });

  it('the switch off: the dialog carries the global-switch sentence', async () => {
    grantState = 'pending';
    mcpEnabled = false;
    renderSetup(other, 'Other assistant');
    await expectState('pending');
    fireEvent.click(screen.getByTestId('assistant-copyable-approve'));
    const dialog = await screen.findByRole('alertdialog');
    expect(
      Array.from(dialog.querySelectorAll('li')).map((li) =>
        li.getAttribute('data-item')
      )
    ).toEqual(['rights', 'globalSwitch', 'notTested']);
  });

  it('ChatGPT manual setup watches codex-cli and carries the Codex sentence', async () => {
    wire('codex-cli');
    grantState = 'pending';
    renderSetup(chatgpt, 'ChatGPT Desktop');
    await expectState('pending');
    fireEvent.click(screen.getByTestId('assistant-copyable-approve'));
    const dialog = await screen.findByRole('alertdialog');
    expect(
      Array.from(dialog.querySelectorAll('li')).map((li) =>
        li.getAttribute('data-item')
      )
    ).toEqual(['rights', 'codex']);
  });

  it.each([
    [
      'a failed consent',
      async () => ({
        success: true,
        data: { consent: { status: 'failed' }, access: { status: 'skipped' } },
      }),
    ],
    ['a rejected channel', async () => Promise.reject(new Error('boom'))],
  ])(
    'approval fails (%s): status stays pending, the failure line takes focus',
    async (_label, response) => {
      grantState = 'pending';
      approveResponse = undefined;
      mockInvoke.mockImplementation(
        ((base) => async (channel: string, params?: unknown) =>
          channel === 'kg:settings:approveAssistant'
            ? response()
            : base(channel, params))(
          mockInvoke.getMockImplementation() as (
            channel: string,
            params?: unknown
          ) => Promise<unknown>
        )
      );
      renderSetup(other, 'Other assistant');
      await expectState('pending');
      fireEvent.click(screen.getByTestId('assistant-copyable-approve'));
      await screen.findByRole('alertdialog');
      fireEvent.click(
        screen.getByRole('button', { name: copy.approve.confirm })
      );
      const failure = await screen.findByTestId(
        'assistant-copyable-approve-failed'
      );
      expect(failure.textContent).toBe(status.approveFailed);
      await waitFor(() => expect(document.activeElement).toBe(failure));
      expect(statusLine()).toHaveAttribute('data-state', 'pending');
      expect(screen.getByTestId('assistant-copyable-approve')).toBeTruthy();
    }
  );

  it('a failure that lands before the dialog returns focus keeps the focus', async () => {
    grantState = 'pending';
    approveResponse = undefined;
    mockInvoke.mockImplementation(
      ((base) => async (channel: string, params?: unknown) =>
        channel === 'kg:settings:approveAssistant'
          ? Promise.reject(new Error('boom'))
          : base(channel, params))(
        mockInvoke.getMockImplementation() as (
          channel: string,
          params?: unknown
        ) => Promise<unknown>
      )
    );
    renderSetup(other, 'Other assistant');
    await expectState('pending');
    fireEvent.click(screen.getByTestId('assistant-copyable-approve'));
    await screen.findByRole('alertdialog');
    // `act` commits the failure before the dialog's deferred close-focus runs:
    // the order that used to send focus back to the status line.
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: copy.approve.confirm })
      );
    });
    const failure = screen.getByTestId('assistant-copyable-approve-failed');
    // Let the dialog's close-focus (a setTimeout) run, then check where focus settled.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.activeElement).toBe(failure);
  });

  it('Ignored elsewhere while the dialog is open: the dialog closes, nothing is written', async () => {
    grantState = 'pending';
    renderSetup(other, 'Other assistant');
    await expectState('pending');
    fireEvent.click(screen.getByTestId('assistant-copyable-approve'));
    await screen.findByRole('alertdialog');
    grantState = 'revoked';
    changed();
    await expectState('revoked');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(callsTo('kg:settings:approveAssistant')).toEqual([]);
    await waitFor(() => expect(document.activeElement).toBe(statusLine()));
  });

  it('a failure line goes once the host leaves pending', async () => {
    grantState = 'pending';
    approveResponse = {
      success: true,
      data: { consent: { status: 'failed' }, access: { status: 'skipped' } },
    };
    renderSetup(other, 'Other assistant');
    await expectState('pending');
    fireEvent.click(screen.getByTestId('assistant-copyable-approve'));
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByRole('button', { name: copy.approve.confirm }));
    await screen.findByTestId('assistant-copyable-approve-failed');
    grantState = 'enabled';
    changed();
    await expectState('enabled');
    await waitFor(() =>
      expect(
        screen.queryByTestId('assistant-copyable-approve-failed')
      ).toBeNull()
    );
  });

  it('Cancel writes nothing and returns focus to Approve', async () => {
    grantState = 'pending';
    renderSetup(other, 'Other assistant');
    await expectState('pending');
    const approve = screen.getByTestId('assistant-copyable-approve');
    fireEvent.click(approve);
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByRole('button', { name: copy.confirm.cancel }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(approve));
    expect(callsTo('kg:settings:approveAssistant')).toEqual([]);
    expect(statusLine()).toHaveAttribute('data-state', 'pending');
  });
});
