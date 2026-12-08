// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.5: connecting a named assistant from Settings → Integrations. The
 * real IntegrationsPanel, guide, dialog and results; only the IPC bridge is
 * mocked.
 *
 * - confirm route: dialog → Connect → progress on the entry → results, focus
 *   on the first result title, announced; the hidden panel re-reads
 *   `mcp_enabled` and the grants;
 * - Cancel / `Esc`: no IPC, focus back on the entry;
 * - result route (Connected): `registerAssistant` only, no dialog, no
 *   consent write;
 * - a failure: one Failed row, Try again repeats the call, the local-AI link.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import IntegrationsPanel from '../../../../src/renderer/src/components/settings/panels/IntegrationsPanel';
import type { IntegrationActions } from '../../../../src/renderer/src/components/settings/types';
import { SETTINGS_NAVIGATE_EVENT } from '../../../../src/renderer/src/pages/settings/settingsNavigation';
import en from '../../../../src/renderer/src/i18n/locales/en.json';

const copy = en.onboarding.assistant;
const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;

const CONSENT_WRITES =
  /^kg:(settings:(update|set|batchUpdate|delete)|privacy:(grantConsent|revokeConsent|updateAgentHostGrant))$/;

const darwinRows = [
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
];

function enabledGrant(host_id: string) {
  return {
    host_id,
    state: 'enabled',
    display_name: null,
    tool_modes: [],
    merge_mode: 'off',
    redacted_fields: [],
    summaries_only: false,
  };
}

const REGISTRATION = {
  host_id: 'claude-desktop',
  server: {
    status: 'registered',
    path: '/h/claude_desktop_config.json',
    backup_path: null,
  },
  skills: { status: 'one_step_left', path: '/d/PersonalFLOW-skills.zip' },
  restart_required: true,
};

const CONNECTED = {
  success: true,
  data: {
    consent: { status: 'granted', outcome: 'created' },
    access: { status: 'turned_on' },
    registration: REGISTRATION,
  },
};

const CONSENT_FAILED = {
  success: true,
  data: {
    consent: { status: 'failed' },
    access: { status: 'skipped' },
    registration: null,
  },
};

interface IpcOptions {
  grants?: unknown[];
  connect?: () => Promise<unknown>;
  mcpEnabled?: boolean;
}

function mockIpc({
  grants = [],
  connect = async () => CONNECTED,
  mcpEnabled = false,
}: IpcOptions = {}) {
  mockInvoke.mockImplementation(async (channel: string, params: unknown) => {
    switch (channel) {
      case 'kg:settings:listAssistants':
        return { success: true, data: darwinRows };
      case 'kg:privacy:listAgentHostGrants':
        return { success: true, data: grants };
      case 'kg:settings:getDatabaseInfo':
        return { success: true, data: { database_path: '/db.sqlite' } };
      case 'kg:settings:get':
        return (params as { key?: string })?.key === 'mcp_enabled'
          ? { success: true, data: mcpEnabled }
          : { success: true, data: null };
      case 'kg:settings:connectAssistant':
        return connect();
      case 'kg:settings:registerAssistant':
        return { success: true, data: REGISTRATION };
      default:
        return { success: true, data: null };
    }
  });
}

const callsTo = (channel: string) =>
  mockInvoke.mock.calls.filter(([c]) => c === channel);
const mcpEnabledReads = () =>
  callsTo('kg:settings:get').filter(
    ([, params]) => (params as { key?: string })?.key === 'mcp_enabled'
  ).length;

const actions: IntegrationActions = {
  onConnect: vi.fn(async () => undefined),
  onDisconnect: vi.fn(async () => undefined),
  onRefresh: vi.fn(async () => undefined),
};

async function openGuide() {
  render(
    <IntegrationsPanel
      services={[]}
      actions={actions}
      onShowMessage={vi.fn()}
    />
  );
  fireEvent.click(await screen.findByRole('button', { name: copy.open }));
  await screen.findByRole('list', { name: copy.title });
}

const entryButton = (name: string) => screen.getByRole('button', { name });

describe('IntegrationsPanel — connect a named assistant (Story 92.5)', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    mockIpc();
  });

  it('confirm → progress on the entry → results with focus on the first title, announced; the panel reloads', async () => {
    let resolveConnect: (value: unknown) => void = () => {};
    mockIpc({
      connect: () =>
        new Promise((resolve) => {
          resolveConnect = resolve;
        }),
    });
    await openGuide();
    const readsBefore = mcpEnabledReads();
    const grantReadsBefore = callsTo('kg:privacy:listAgentHostGrants').length;

    fireEvent.click(entryButton('Claude Desktop'));
    const dialog = await screen.findByRole('alertdialog');
    // Access is off: the global-switch sentence is listed.
    expect(
      within(dialog).getByText(
        copy.confirm.globalSwitch.replace('{{name}}', 'Claude Desktop')
      )
    ).toBeTruthy();

    fireEvent.click(
      within(dialog).getByRole('button', { name: copy.confirm.connect })
    );

    await waitFor(() =>
      expect(callsTo('kg:settings:connectAssistant')).toHaveLength(1)
    );
    expect(callsTo('kg:settings:connectAssistant')[0][1]).toEqual({
      host_id: 'claude-desktop',
    });
    await waitFor(() =>
      expect(
        entryButton('Claude Desktop').closest('li')?.getAttribute('data-state')
      ).toBe('inProgress')
    );

    resolveConnect(CONNECTED);

    const results = await screen.findByTestId('assistant-results');
    const connectedTitle = within(results).getByText(copy.result.connected);
    await waitFor(() =>
      expect(document.activeElement).toBe(connectedTitle.closest('p'))
    );
    expect(
      within(results).getByText(copy.result.skillsOneStepLeft)
    ).toBeTruthy();
    expect(
      within(results).getByText(
        copy.result.restart.replace('{{name}}', 'Claude Desktop'),
        { exact: false }
      )
    ).toBeTruthy();
    expect(screen.getByTestId('assistant-announce-polite')).toHaveTextContent(
      copy.result.announce.connected.replace('{{name}}', 'Claude Desktop')
    );
    // The renderer wrote no consent itself, and no local-AI link on success.
    expect(
      mockInvoke.mock.calls.filter(([c]) => CONSENT_WRITES.test(String(c)))
    ).toEqual([]);
    expect(screen.queryByText(copy.result.localAi)).toBeNull();
    // The hidden panel re-read the switch and the grants.
    await waitFor(() =>
      expect(mcpEnabledReads()).toBeGreaterThan(readsBefore + 1)
    );
    await waitFor(() =>
      expect(callsTo('kg:privacy:listAgentHostGrants').length).toBeGreaterThan(
        grantReadsBefore
      )
    );
  });

  it('ChatGPT: the Codex sentence is listed, no switch sentence while access is on, and the grant is codex-cli', async () => {
    mockIpc({ mcpEnabled: true });
    await openGuide();
    fireEvent.click(entryButton('ChatGPT Desktop'));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(copy.confirm.codex)).toBeTruthy();
    expect(
      within(dialog).queryByText(
        copy.confirm.globalSwitch.replace('{{name}}', 'ChatGPT Desktop')
      )
    ).toBeNull();
    fireEvent.click(
      within(dialog).getByRole('button', { name: copy.confirm.connect })
    );
    await waitFor(() =>
      expect(callsTo('kg:settings:connectAssistant')[0]?.[1]).toEqual({
        host_id: 'codex-cli',
      })
    );
  });

  it.each([
    [
      'Cancel',
      () =>
        fireEvent.click(
          screen.getByRole('button', { name: copy.confirm.cancel })
        ),
    ],
    [
      'Esc',
      () =>
        fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' }),
    ],
  ])('%s: no IPC write and focus back on the entry', async (_label, close) => {
    await openGuide();
    fireEvent.click(entryButton('Claude Desktop'));
    await screen.findByRole('alertdialog');

    close();

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(entryButton('Claude Desktop'))
    );
    expect(callsTo('kg:settings:connectAssistant')).toEqual([]);
    expect(callsTo('kg:settings:registerAssistant')).toEqual([]);
    expect(
      mockInvoke.mock.calls.filter(([c]) => CONSENT_WRITES.test(String(c)))
    ).toEqual([]);
  });

  it('a Connected entry runs registerAssistant only: no dialog, no consent write', async () => {
    mockIpc({ grants: [enabledGrant('claude-desktop')] });
    await openGuide();
    fireEvent.click(entryButton('Claude Desktop'));

    const results = await screen.findByTestId('assistant-results');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(callsTo('kg:settings:registerAssistant')[0][1]).toEqual({
      host_id: 'claude-desktop',
    });
    expect(callsTo('kg:settings:connectAssistant')).toEqual([]);
    expect(within(results).getByText(copy.result.connected)).toBeTruthy();
  });

  it('a failure: one Failed row, announced assertively, the local-AI link; Try again repeats the call', async () => {
    let resolveRetry: (value: unknown) => void = () => {};
    const connect = vi
      .fn()
      .mockResolvedValueOnce(CONSENT_FAILED)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRetry = resolve;
          })
      );
    mockIpc({ connect });
    await openGuide();
    fireEvent.click(entryButton('Claude Desktop'));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(
      within(dialog).getByRole('button', { name: copy.confirm.connect })
    );

    const results = await screen.findByTestId('assistant-results');
    const failedTitle = within(results).getByText(
      copy.result.failed.replace('{{name}}', 'Claude Desktop')
    );
    expect(failedTitle.closest('li')).toHaveAttribute('data-state', 'failed');
    expect(within(results).getAllByRole('listitem')).toHaveLength(1);
    await waitFor(() =>
      expect(document.activeElement).toBe(failedTitle.closest('p'))
    );
    expect(
      screen.getByTestId('assistant-announce-assertive')
    ).toHaveTextContent(
      copy.result.announce.failed.replace('{{name}}', 'Claude Desktop')
    );
    expect(screen.getByText(copy.result.localAi)).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', {
        name: copy.result.tryAgainLabel.replace('{{name}}', 'Claude Desktop'),
      })
    );
    await waitFor(() => expect(connect).toHaveBeenCalledTimes(2));
    // While it retries, the entry shows the progress and holds focus.
    await waitFor(() =>
      expect(document.activeElement).toBe(entryButton('Claude Desktop'))
    );
    resolveRetry(CONNECTED);
    await screen.findByText(copy.result.connected);
    expect(screen.queryByText(copy.result.localAi)).toBeNull();
  });

  it('the local-AI link opens the AI Providers tab (D5)', async () => {
    mockIpc({ connect: async () => CONSENT_FAILED });
    const navigate = vi.fn();
    window.addEventListener(SETTINGS_NAVIGATE_EVENT, navigate);
    try {
      await openGuide();
      fireEvent.click(entryButton('Claude Desktop'));
      const dialog = await screen.findByRole('alertdialog');
      fireEvent.click(
        within(dialog).getByRole('button', { name: copy.confirm.connect })
      );
      fireEvent.click(await screen.findByText(copy.result.localAi));
      expect(navigate).toHaveBeenCalledTimes(1);
      expect((navigate.mock.calls[0][0] as CustomEvent).detail).toEqual({
        tab: 'aiProviders',
      });
    } finally {
      window.removeEventListener(SETTINGS_NAVIGATE_EVENT, navigate);
    }
  });
});
