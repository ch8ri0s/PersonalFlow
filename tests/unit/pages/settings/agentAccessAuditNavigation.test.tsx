// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 69.9 — the AI Agent Access audit link must land ON the audit entry.
 *
 * It used to switch tabs only: `TabsContent` unmounts inactive tabs, so the
 * Privacy panel's own listener did not exist when the event fired, and an
 * active settings search switched straight back to a matching tab. This runs
 * the real page, real `useSettingsLogic` + search, real tabs, the real AI
 * Agent Access panel and the real Privacy → Audit Log rows; only IPC data,
 * unrelated panels and the audit-log query are stubbed. Story 71.6: the
 * Agent Activity link and the tray open the Agent Activity tab instead.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SettingsPage } from '../../../../src/renderer/src/pages/settings';
import { agentAccessRouterState } from '../../../../src/renderer/src/pages/settings/agentAccessNavigation';
import {
  agentActivityRouterState,
  localAIGuideRouterState,
  navigateToAiProviders,
  navigateToLocalAIGuide,
} from '../../../../src/renderer/src/pages/settings/settingsNavigation';

const { stub } = vi.hoisted(() => ({
  stub: (testId: string) => () => <div data-testid={testId} />,
}));

vi.mock('../../../../src/renderer/src/hooks/app/useSettings', () => ({
  useSettings: () => ({
    settings: {},
    isLoading: false,
    isSaving: false,
    updateSetting: vi.fn(),
    updateSettings: vi.fn(),
    showMessage: vi.fn(),
    loadSettings: vi.fn(),
  }),
}));

vi.mock('../../../../src/renderer/src/hooks/app/useIntegrationStatus', () => ({
  useIntegrationStatus: () => ({
    gmailStatus: {},
    linkedinStatus: {},
    macContactsStatus: {},
    calendarStatus: {},
    connectIntegration: vi.fn(),
    disconnectIntegration: vi.fn(),
    refreshIntegration: vi.fn(),
    loadAllStatuses: vi.fn(),
  }),
}));

vi.mock('../../../../src/renderer/src/hooks/app/useUserProfile', () => ({
  useUserProfile: () => ({
    profile: null,
    saving: false,
    updateProfile: vi.fn(),
    updateRegion: vi.fn(),
    addEmail: vi.fn(),
    updateEmail: vi.fn(),
    removeEmail: vi.fn(),
  }),
}));

vi.mock(
  '../../../../src/renderer/src/pages/settings/integrationServices',
  () => ({
    createIntegrationServices: () => [],
  })
);

vi.mock('../../../../src/renderer/src/services/AnalyticsService', () => ({
  analyticsService: { trackEvent: vi.fn() },
}));

vi.mock('../../../../src/renderer/src/hooks/privacy/useAuditLog', () => ({
  useAuditLog: () => ({
    entries: [
      {
        id: 'audit-other',
        eventType: 'data_access',
        description: 'earlier call',
        integration: 'mcp',
        processedLocally: true,
        metadataJson: null,
        timestamp: '2026-10-16T09:00:00.000Z',
      },
      {
        id: 'audit-7',
        eventType: 'consent_change',
        description: 'AI agent access setting "mcp_enabled" disabled by user',
        integration: 'mcp',
        processedLocally: true,
        metadataJson: null,
        timestamp: '2026-10-16T10:00:00.000Z',
      },
    ],
    total: 2,
    page: 0,
    totalPages: 1,
    isLoading: false,
    error: null,
    filters: {},
    setFilters: vi.fn(),
    setPage: vi.fn(),
    exportLog: vi.fn(),
  }),
}));

// The Integrations tab is reduced to the panel under test.
vi.mock(
  '../../../../src/renderer/src/components/settings/panels/IntegrationsPanel',
  async () => {
    const { default: MCPSettingsSection } =
      await import('../../../../src/renderer/src/components/settings/panels/MCPSettingsSection');
    return { default: () => <MCPSettingsSection /> };
  }
);
vi.mock(
  '../../../../src/renderer/src/components/settings/panels/GeneralSettingsPanel',
  () => ({ default: stub('general-panel') })
);
vi.mock(
  '../../../../src/renderer/src/components/settings/panels/UserProfilePanel',
  () => ({ default: stub('profile-panel') })
);
vi.mock(
  '../../../../src/renderer/src/components/settings/panels/AISettingsPanel',
  () => ({ default: stub('ai-panel') })
);
vi.mock(
  '../../../../src/renderer/src/components/settings/panels/AIProvidersPanel',
  () => ({
    // Story 91.9: exposes the one-shot local AI guide request it receives.
    default: (props: {
      localAIGuideRequest?: { requestId: number } | null;
    }) => (
      <div
        data-testid="ai-providers-panel"
        data-guide-request={props.localAIGuideRequest?.requestId ?? ''}
      />
    ),
  })
);
vi.mock(
  '../../../../src/renderer/src/components/settings/panels/DiagnosticsPanel',
  () => ({ default: stub('diagnostics-panel') })
);
vi.mock(
  '../../../../src/renderer/src/components/settings/panels/DataStoragePanel',
  () => ({ default: stub('data-storage-panel') })
);
vi.mock(
  '../../../../src/renderer/src/components/settings/privacy/TelemetrySettings',
  () => ({ default: stub('telemetry-settings') })
);
vi.mock(
  '../../../../src/renderer/src/components/settings/privacy/AuditLogFilterBar',
  () => ({ default: stub('audit-log-filter-bar') })
);

const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;

function searchInput(): HTMLInputElement {
  return screen.getByTestId('settings-search-input') as HTMLInputElement;
}

function renderPage(
  initialEntries?: Parameters<typeof MemoryRouter>[0]['initialEntries']
) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <SettingsPage themeMode="light" setThemeMode={() => undefined} />
    </MemoryRouter>
  );
}

describe('AI Agent Access → Privacy audit deep link (Story 69.9)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInvoke.mockImplementation(
      async (channel: string, params?: { key?: string }) => {
        if (channel === 'kg:settings:get') {
          return {
            success: true,
            data: params?.key === 'mcp_enabled' ? true : null,
          };
        }
        if (channel === 'kg:privacy:getAgentActivity') {
          return {
            success: true,
            data: { entries: [], total: 0, limit: 50, offset: 0 },
          };
        }
        if (channel === 'kg:settings:update') {
          return {
            success: true,
            data: {
              setting: {},
              audit_entry_id: 'audit-7',
              audit_status: 'recorded',
            },
          };
        }
        return { success: true, data: null };
      }
    );
  });

  it('clears the search, opens Privacy → Audit Log and marks the entry aria-current', async () => {
    await act(async () => {
      renderPage();
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('page-settings-tab-integrations'));
    });
    // An active search that matches only the Integrations tab.
    await act(async () => {
      fireEvent.change(searchInput(), { target: { value: 'AI Agent Access' } });
    });
    expect(
      screen.getByTestId('page-settings-integrations-panel')
    ).toBeInTheDocument();

    // Turn access off: the panel records an audit entry and links it.
    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-enabled-toggle'));
    });
    const link = await screen.findByTestId('mcp-audit-entry-link');

    await act(async () => {
      fireEvent.click(link);
    });

    await waitFor(() =>
      expect(
        screen.getByTestId('page-settings-privacy-panel')
      ).toBeInTheDocument()
    );
    expect(searchInput().value).toBe('');
    const audit = within(screen.getByTestId('privacy-section-audit'));
    expect(audit.getByTestId('audit-log-panel')).toBeInTheDocument();
    expect(audit.getByTestId('audit-log-entry-audit-7')).toHaveAttribute(
      'aria-current',
      'true'
    );
    expect(
      audit.getByTestId('audit-log-entry-audit-other')
    ).not.toHaveAttribute('aria-current');
  });

  it('drops the deep-link target once the user leaves Privacy', async () => {
    await act(async () => {
      renderPage();
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('page-settings-tab-integrations'));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-enabled-toggle'));
    });
    await act(async () => {
      fireEvent.click(await screen.findByTestId('mcp-audit-entry-link'));
    });
    expect(
      await screen.findByTestId('audit-log-entry-audit-7')
    ).toHaveAttribute('aria-current', 'true');

    await act(async () => {
      fireEvent.click(screen.getByTestId('page-settings-tab-general'));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('page-settings-tab-privacy'));
    });

    expect(
      screen.getByTestId('page-settings-privacy-panel')
    ).toBeInTheDocument();
    expect(screen.queryByTestId('audit-log-panel')).not.toBeInTheDocument();
    expect(document.querySelector('[aria-current]')).toBeNull();
  });

  it('Story 71.6: the Agent Activity link opens the Agent Activity tab, not the raw audit log', async () => {
    await act(async () => {
      renderPage();
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('page-settings-tab-integrations'));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-activity-entry'));
    });

    const tab = within(
      await screen.findByTestId('page-settings-agentActivity-panel')
    );
    expect(tab.getByTestId('agent-activity-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('audit-log-panel')).not.toBeInTheDocument();
  });

  it('Story 92.5 (D5): navigateToAiProviders opens the AI Providers tab', async () => {
    await act(async () => {
      renderPage();
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('page-settings-tab-integrations'));
    });
    await act(async () => {
      navigateToAiProviders();
    });

    const tab = within(
      await screen.findByTestId('page-settings-aiProviders-panel')
    );
    expect(tab.getByTestId('ai-providers-panel')).toBeInTheDocument();
  });

  it('Story 70.6 / 71.6: router state from the tray opens Agent Activity once the page mounts, once per entry', async () => {
    const entry = {
      pathname: '/settings',
      state: agentActivityRouterState(),
      key: 'tray-1',
    };
    let view!: ReturnType<typeof renderPage>;
    await act(async () => {
      view = renderPage([entry]);
    });

    expect(
      await screen.findByTestId('agent-activity-panel')
    ).toBeInTheDocument();
    expect(screen.queryByTestId('audit-log-panel')).not.toBeInTheDocument();
    expect(
      screen.getByTestId('page-settings-agentActivity-panel')
    ).toBeInTheDocument();

    // The same location entry is not applied again on a remount.
    view.unmount();
    await act(async () => {
      renderPage([entry]);
    });
    expect(
      screen.queryByTestId('agent-activity-panel')
    ).not.toBeInTheDocument();
  });

  it('Story 92.5 (D5): navigateToAiProviders opens AI Providers without the guide', async () => {
    await act(async () => {
      renderPage();
    });
    await act(async () => {
      navigateToAiProviders();
    });
    expect(await screen.findByTestId('ai-providers-panel')).toHaveAttribute(
      'data-guide-request',
      ''
    );
  });

  it('Story 91.9: navigateToLocalAIGuide opens AI Providers with a new guide request each time; leaving the tab drops it', async () => {
    await act(async () => {
      renderPage();
    });
    await act(async () => {
      navigateToLocalAIGuide();
    });
    expect(await screen.findByTestId('ai-providers-panel')).toHaveAttribute(
      'data-guide-request',
      '1'
    );

    await act(async () => {
      navigateToLocalAIGuide();
    });
    expect(screen.getByTestId('ai-providers-panel')).toHaveAttribute(
      'data-guide-request',
      '2'
    );

    // Leaving the tab drops the request: a plain revisit opens the panel.
    await act(async () => {
      fireEvent.click(screen.getByTestId('page-settings-tab-integrations'));
    });
    await act(async () => {
      navigateToAiProviders();
    });
    expect(await screen.findByTestId('ai-providers-panel')).toHaveAttribute(
      'data-guide-request',
      ''
    );
  });

  it('Story 91.9: router state from the chat or palette setup link opens the local AI guide once the page mounts, once per entry', async () => {
    const entry = {
      pathname: '/settings',
      state: localAIGuideRouterState(),
      key: 'chat-setup-1',
    };
    let view!: ReturnType<typeof renderPage>;
    await act(async () => {
      view = renderPage([entry]);
    });

    const tab = within(
      await screen.findByTestId('page-settings-aiProviders-panel')
    );
    expect(tab.getByTestId('ai-providers-panel')).toHaveAttribute(
      'data-guide-request',
      '1'
    );

    // The same location entry is not applied again on a remount.
    view.unmount();
    await act(async () => {
      renderPage([entry]);
    });
    expect(screen.queryByTestId('ai-providers-panel')).not.toBeInTheDocument();
  });

  it('Story 71.9: router state from a pending-host notice opens AI Agent Access once; another tab then stays active', async () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView =
      scrollIntoView as unknown as HTMLElement['scrollIntoView'];
    await act(async () => {
      renderPage([
        {
          pathname: '/settings',
          state: agentAccessRouterState(),
          key: 'notice-1',
        },
      ]);
    });

    expect(
      await screen.findByTestId('page-settings-integrations-panel')
    ).toBeInTheDocument();
    const card = screen.getByTestId('mcp-settings-section');
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
    expect(scrollIntoView.mock.contexts[0]).toBe(card);

    // handleTabChange changes identity on every tab change: the request
    // must not be re-applied and pull the user back to Integrations.
    await act(async () => {
      fireEvent.click(screen.getByTestId('page-settings-tab-general'));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 250));
    });
    expect(screen.getByTestId('general-panel')).toBeInTheDocument();
    expect(
      screen.queryByTestId('page-settings-integrations-panel')
    ).not.toBeInTheDocument();
  });
});
