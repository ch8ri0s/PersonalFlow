// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.4: the assistant guide in Settings → Integrations. Renders the
 * real IntegrationsPanel and AI Agent Access section (only the IPC bridge is
 * mocked): "Pick an assistant" swaps the panel for the guide with focus on
 * its title; Back restores the panel, focuses the opener and has run no
 * write; a copyable-setup pick (D1, Other or Manual setup until Story 92.6)
 * returns to the snippet area, expanded, scrolled to and focused. The named
 * assistants' connect flow (Story 92.5) is in
 * IntegrationsPanel.assistantConnect.test.tsx.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import IntegrationsPanel from '../../../../src/renderer/src/components/settings/panels/IntegrationsPanel';
import type { IntegrationActions } from '../../../../src/renderer/src/components/settings/types';
import en from '../../../../src/renderer/src/i18n/locales/en.json';

const copy = en.onboarding.assistant;
const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;

/** Channels that write settings or consent: none may run on open → Back. */
const WRITE_CHANNEL =
  /^kg:(settings:(update|set|batchUpdate|delete|changeNotesPath)|privacy:(grantConsent|revokeConsent|updateAgentHostGrant))$/;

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
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'kg:settings:listAssistants') {
        return { success: true, data: darwinRows };
      }
      if (channel === 'kg:privacy:listAgentHostGrants') {
        return { success: true, data: [] };
      }
      if (channel === 'kg:settings:getDatabaseInfo') {
        return {
          success: true,
          data: { database_path: '/db.sqlite', mcp_config_json: '{}' },
        };
      }
      return { success: true, data: null };
    });
    vi.mocked(Element.prototype.scrollIntoView).mockClear();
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

  it('an Other pick (D1) returns to the snippet area: expanded, scrolled to and focused, nothing written', async () => {
    renderPanel();
    await openGuide();

    fireEvent.click(screen.getByRole('button', { name: copy.other }));

    await waitFor(() =>
      expect(screen.queryByTestId('assistant-guide')).toBeNull()
    );
    const area = screen.getByTestId('mcp-config-section');
    expect(area).toHaveAttribute('tabindex', '-1');
    await waitFor(() => expect(document.activeElement).toBe(area));
    expect(screen.getByTestId('mcp-config-toggle')).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    expect(scroll.mock.contexts).toContain(area);
    expect(writeCalls()).toEqual([]);
  });
});
