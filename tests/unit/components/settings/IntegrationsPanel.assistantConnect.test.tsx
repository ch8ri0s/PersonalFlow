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
  /^kg:(settings:(update|set|batchUpdate|delete|revokeAssistant)|privacy:(grantConsent|revokeConsent|updateAgentHostGrant))$/;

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
  register?: () => Promise<unknown>;
  mcpEnabled?: boolean;
  rows?: unknown[];
  reveal?: () => Promise<unknown>;
}

function mockIpc({
  grants = [],
  connect = async () => CONNECTED,
  register = async () => ({ success: true, data: REGISTRATION }),
  mcpEnabled = false,
  rows = darwinRows,
  reveal = async () => ({ success: true, data: true }),
}: IpcOptions = {}) {
  mockInvoke.mockImplementation(async (channel: string, params: unknown) => {
    switch (channel) {
      case 'kg:settings:listAssistants':
        return { success: true, data: rows };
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
        return register();
      case 'kg:settings:revealSkillPack':
        return reveal();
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

  it.each([
    ['shown', { success: true, data: true }, false],
    ['moved away', { success: false, code: 'NOT_FOUND', error: 'gone' }, true],
  ])(
    'Add the skills → Show the ZIP file asks main to reveal the pack (%s)',
    async (_label, answer, missing) => {
      mockIpc({ reveal: async () => answer });
      await openGuide();
      fireEvent.click(entryButton('Claude Desktop'));
      const dialog = await screen.findByRole('alertdialog');
      fireEvent.click(
        within(dialog).getByRole('button', { name: copy.confirm.connect })
      );
      const results = await screen.findByTestId('assistant-results');

      fireEvent.click(
        within(results).getByRole('button', {
          name: copy.result.revealSkillPack,
        })
      );

      await waitFor(() =>
        expect(callsTo('kg:settings:revealSkillPack')).toHaveLength(1)
      );
      const missingText = copy.result.skillPackMissing.replace(
        '{{name}}',
        'Claude Desktop'
      );
      if (missing) {
        expect(
          await within(results).findByText(missingText, { exact: false })
        ).toBeInTheDocument();
      } else {
        expect(
          within(results).queryByText(missingText, { exact: false })
        ).toBeNull();
      }
    }
  );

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

  it('a Connected entry runs registerAssistant only while access is on: no dialog, no consent write', async () => {
    mockIpc({ grants: [enabledGrant('claude-desktop')], mcpEnabled: true });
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

  it('a Connected entry whose registration fails: Try again repeats registerAssistant, never connectAssistant', async () => {
    const register = vi
      .fn()
      .mockResolvedValueOnce({ success: false, error: 'disk' })
      .mockResolvedValueOnce({ success: true, data: REGISTRATION });
    mockIpc({
      grants: [enabledGrant('claude-desktop')],
      mcpEnabled: true,
      register,
    });
    await openGuide();
    fireEvent.click(entryButton('Claude Desktop'));

    fireEvent.click(
      await screen.findByRole('button', {
        name: copy.result.tryAgainLabel.replace('{{name}}', 'Claude Desktop'),
      })
    );
    await screen.findByText(copy.result.connected);
    expect(callsTo('kg:settings:registerAssistant')).toHaveLength(2);
    expect(callsTo('kg:settings:connectAssistant')).toEqual([]);
  });

  it('a Connected entry while access is off opens the dialog; nothing is registered before Connect', async () => {
    mockIpc({ grants: [enabledGrant('claude-desktop')], mcpEnabled: false });
    await openGuide();
    fireEvent.click(entryButton('Claude Desktop'));

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(copy.confirm.globalSwitch)).toBeTruthy();
    expect(callsTo('kg:settings:registerAssistant')).toEqual([]);
    expect(callsTo('kg:settings:connectAssistant')).toEqual([]);

    fireEvent.click(
      within(dialog).getByRole('button', { name: copy.confirm.connect })
    );
    await waitFor(() =>
      expect(callsTo('kg:settings:connectAssistant')).toHaveLength(1)
    );
    expect(callsTo('kg:settings:registerAssistant')).toEqual([]);
  });

  it('a Not verified entry: the dialog lists the not-tested sentence', async () => {
    mockIpc({
      rows: [{ ...darwinRows[0], verification: 'not-verified' }],
    });
    await openGuide();
    fireEvent.click(screen.getByText('Claude Desktop').closest('button')!);
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByText(
        copy.confirm.notTested.replace('{{name}}', 'Claude Desktop')
      )
    ).toBeTruthy();
  });

  it('Back to the list returns to the picker with focus on the entry, now Connected (grants re-read)', async () => {
    const grants: unknown[] = [];
    mockIpc({
      grants,
      connect: async () => {
        grants.push(enabledGrant('claude-desktop'));
        return CONNECTED;
      },
    });
    await openGuide();
    const entryRow = () => entryButton('Claude Desktop').closest('li')!;
    expect(within(entryRow()).queryByText(copy.statuses.connected)).toBeNull();
    fireEvent.click(entryButton('Claude Desktop'));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(
      within(dialog).getByRole('button', { name: copy.confirm.connect })
    );
    await screen.findByTestId('assistant-results');

    fireEvent.click(screen.getByText(copy.result.backToList));

    await screen.findByRole('list', { name: copy.title });
    expect(screen.queryByTestId('assistant-results')).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(entryButton('Claude Desktop'))
    );
    await waitFor(() =>
      expect(within(entryRow()).getByText(copy.statuses.connected)).toBeTruthy()
    );
  });

  it('a second pick while connecting is ignored (Other included) and Back is disabled', async () => {
    let resolveConnect: (value: unknown) => void = () => {};
    mockIpc({
      connect: () =>
        new Promise((resolve) => {
          resolveConnect = resolve;
        }),
    });
    await openGuide();
    fireEvent.click(entryButton('Claude Desktop'));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(
      within(dialog).getByRole('button', { name: copy.confirm.connect })
    );
    await waitFor(() =>
      expect(
        entryButton('Claude Desktop').closest('li')?.getAttribute('data-state')
      ).toBe('inProgress')
    );
    const reads = mcpEnabledReads();

    fireEvent.click(entryButton('ChatGPT Desktop'));
    fireEvent.click(screen.getByRole('button', { name: copy.other }));

    expect(screen.getByRole('button', { name: copy.back })).toBeDisabled();
    expect(screen.getByTestId('assistant-guide')).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(mcpEnabledReads()).toBe(reads);
    expect(callsTo('kg:settings:connectAssistant')).toHaveLength(1);

    resolveConnect(CONNECTED);
    await screen.findByTestId('assistant-results');
    expect(screen.getByRole('button', { name: copy.back })).toBeEnabled();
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

  it('the local-AI link opens the local AI guide in AI Providers (D5, Story 91.9)', async () => {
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
        guide: 'localAi',
      });
    } finally {
      window.removeEventListener(SETTINGS_NAVIGATE_EVENT, navigate);
    }
  });
});

describe('IntegrationsPanel — approve "Other assistant" from the copyable setup (Story 92.7)', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
  });

  it('Approve → confirm → approveAssistant; the hidden panel re-reads the switch and the grants', async () => {
    mockIpc({
      grants: [{ ...enabledGrant('other-assistant'), state: 'pending' }],
    });
    const base = mockInvoke.getMockImplementation() as (
      channel: string,
      params?: unknown
    ) => Promise<unknown>;
    mockInvoke.mockImplementation(async (channel: string, params?: unknown) =>
      channel === 'kg:settings:approveAssistant'
        ? {
            success: true,
            data: {
              consent: { status: 'granted', outcome: 'created' },
              access: { status: 'turned_on' },
            },
          }
        : base(channel, params)
    );
    await openGuide();
    fireEvent.click(screen.getByRole('button', { name: copy.other }));
    const approve = await screen.findByTestId('assistant-copyable-approve');
    const readsBefore = mcpEnabledReads();
    const grantReadsBefore = callsTo('kg:privacy:listAgentHostGrants').length;

    fireEvent.click(approve);
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(
      within(dialog).getByRole('button', { name: copy.approve.confirm })
    );

    await waitFor(() =>
      expect(callsTo('kg:settings:approveAssistant')).toHaveLength(1)
    );
    expect(callsTo('kg:settings:approveAssistant')[0][1]).toEqual({
      host_id: 'other-assistant',
    });
    // The hidden panel re-read the switch (beyond the dialog's own read) and
    // the grants, so a stale Off switch cannot later create the legacy grant.
    await waitFor(() =>
      expect(mcpEnabledReads()).toBeGreaterThan(readsBefore + 1)
    );
    await waitFor(() =>
      expect(callsTo('kg:privacy:listAgentHostGrants').length).toBeGreaterThan(
        grantReadsBefore
      )
    );
    expect(
      mockInvoke.mock.calls.filter(([c]) => CONSENT_WRITES.test(String(c)))
    ).toEqual([]);
  });
});
