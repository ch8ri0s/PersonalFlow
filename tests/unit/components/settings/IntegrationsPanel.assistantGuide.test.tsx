// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.4: the assistant guide in Settings → Integrations. Renders the
 * real IntegrationsPanel and AI Agent Access section (only the IPC bridge is
 * mocked): "Pick an assistant" swaps the panel for the guide with focus on
 * its title; Back restores the panel, focuses the opener and has run no
 * write. Story 92.6: Other or a Manual setup entry opens the copyable setup
 * in place of the picker, with no dialog; copying both snippets and leaving
 * writes nothing and grants nothing. The named assistants' connect flow
 * (Story 92.5) is in IntegrationsPanel.assistantConnect.test.tsx.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import IntegrationsPanel from '../../../../src/renderer/src/components/settings/panels/IntegrationsPanel';
import type { IntegrationActions } from '../../../../src/renderer/src/components/settings/types';
import en from '../../../../src/renderer/src/i18n/locales/en.json';

const copy = en.onboarding.assistant;
const settingsCopy = en.settings.integrations.mcp;
const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;

/**
 * Channels that write settings, consent or an assistant's config: none may
 * run on open → Back, nor from the copyable setup.
 */
const WRITE_CHANNEL =
  /^kg:(settings:(update|set|batchUpdate|delete|changeNotesPath|connectAssistant|registerAssistant|approveAssistant|revokeAssistant)|privacy:(grantConsent|revokeConsent|declineConsent|setTelemetryEnabled|updateAgentHostGrant))$/;

const CONFIG_JSON = '{"mcpServers":{"personalflow":{"command":"node"}}}';
const INSTALL_COMMAND =
  'node /repo/dist-mcp/mcp/server.js --install-skill /Users/ada/.agents/skills';
const DESKTOP_JSON = '{"mcpServers":{"personalflow":{"args":["--host"]}}}';
const OTHER_JSON =
  '{"mcpServers":{"personalflow":{"args":["--host","other-assistant"]}}}';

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

let rows: unknown[] = darwinRows;

const actions: IntegrationActions = {
  onConnect: vi.fn(async () => undefined),
  onDisconnect: vi.fn(async () => undefined),
  onRefresh: vi.fn(async () => undefined),
};

function renderPanel() {
  render(
    <IntegrationsPanel
      services={[]}
      actions={actions}
      onShowMessage={vi.fn()}
    />
  );
}

function writeCalls(): string[] {
  return mockInvoke.mock.calls
    .map(([channel]) => String(channel))
    .filter((channel) => WRITE_CHANNEL.test(channel));
}

async function openGuide(): Promise<HTMLElement> {
  const opener = await screen.findByRole('button', { name: copy.open });
  fireEvent.click(opener);
  await screen.findByRole('list', { name: copy.title });
  return opener;
}

describe('IntegrationsPanel — assistant guide (Story 92.4)', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    rows = darwinRows;
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'kg:settings:listAssistants') {
        return { success: true, data: rows };
      }
      if (channel === 'kg:privacy:listAgentHostGrants') {
        return { success: true, data: [] };
      }
      if (channel === 'kg:settings:getDatabaseInfo') {
        return {
          success: true,
          data: {
            database_path: '/db.sqlite',
            mcp_config_json: CONFIG_JSON,
            mcp_claude_desktop_snippet: DESKTOP_JSON,
            mcp_other_snippet: OTHER_JSON,
            mcp_skill_install_command: INSTALL_COMMAND,
          },
        };
      }
      return { success: true, data: null };
    });
    vi.mocked(Element.prototype.scrollIntoView).mockClear();
  });

  const originalClipboard = Object.getOwnPropertyDescriptor(
    navigator,
    'clipboard'
  );
  afterEach(() => {
    if (originalClipboard) {
      Object.defineProperty(navigator, 'clipboard', originalClipboard);
    } else {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('"Pick an assistant" swaps the panel for the guide, with focus on its title', async () => {
    renderPanel();
    await openGuide();

    const title = screen.getByRole('heading', { level: 2, name: copy.title });
    expect(document.activeElement).toBe(title);
    // In-shell view: the panel is hidden, not replaced by a route.
    expect(
      screen.getByTestId('mcp-settings-section').closest('[hidden]')
    ).not.toBeNull();
    expect(screen.getByText('Claude Desktop')).toBeTruthy();
    expect(screen.getByText(copy.other)).toBeTruthy();
  });

  it('Back restores Settings, focuses the opener and runs no write', async () => {
    renderPanel();
    const opener = await openGuide();

    fireEvent.click(screen.getByRole('button', { name: copy.back }));

    await waitFor(() =>
      expect(screen.queryByTestId('assistant-guide')).toBeNull()
    );
    expect(
      screen.getByTestId('mcp-settings-section').closest('[hidden]')
    ).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(writeCalls()).toEqual([]);
  });

  it('Other opens the copyable setup with no dialog; copying both and leaving writes nothing', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    renderPanel();
    const opener = await openGuide();

    const other = screen.getByRole('button', { name: copy.other });
    fireEvent.click(other);

    // Story 92.7: Other is named "Other assistant" (its own host id).
    const heading = await screen.findByRole('heading', {
      level: 3,
      name: copy.copyable.titleNamed.replace(
        '{{name}}',
        settingsCopy.hosts.hostLabels['other-assistant']
      ),
    });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    // In place of the picker, inside the guide.
    expect(screen.queryByRole('list', { name: copy.title })).toBeNull();
    expect(
      screen.getByText(copy.copyable.steps.other.openSettings)
    ).toBeTruthy();

    fireEvent.click(
      await screen.findByRole('button', {
        name: settingsCopy.copySnippetLabel.replace(
          '{{snippet}}',
          copy.copyable.config.other.title
        ),
      })
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: settingsCopy.copySnippetLabel.replace(
          '{{snippet}}',
          copy.copyable.install.title
        ),
      })
    );
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    // Story 92.7: the `--host other-assistant` entry, not the generic one.
    expect(writeText.mock.calls.map(([text]) => text)).toEqual([
      OTHER_JSON,
      INSTALL_COMMAND,
    ]);

    fireEvent.click(
      screen.getByRole('button', { name: copy.result.backToList })
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: copy.other })
      )
    );

    fireEvent.click(screen.getByRole('button', { name: copy.back }));
    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(writeCalls()).toEqual([]);
  });

  it('a Manual Claude Desktop entry (fixture row) shows the claude_desktop_config.json snippet', async () => {
    rows = [{ ...darwinRows[0], registration: 'manual' }, darwinRows[1]];
    renderPanel();
    await openGuide();

    fireEvent.click(screen.getByRole('button', { name: /Claude Desktop/ }));

    await screen.findByRole('heading', {
      level: 3,
      name: copy.copyable.titleNamed.replace('{{name}}', 'Claude Desktop'),
    });
    expect(
      (await screen.findByTestId('assistant-copyable-config')).textContent
    ).toBe(DESKTOP_JSON);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(writeCalls()).toEqual([]);
  });
});
