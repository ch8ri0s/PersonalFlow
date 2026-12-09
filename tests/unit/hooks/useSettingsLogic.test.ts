import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useSettingsLogic } from '../../../src/renderer/src/pages/settings/useSettingsLogic';

// Mock dependencies
vi.mock('../../../src/renderer/src/hooks/app/useSettings', () => ({
  useSettings: vi.fn(),
}));

vi.mock('../../../src/renderer/src/hooks/ui/useSettingsSearch', () => ({
  useSettingsSearch: vi.fn(),
}));

vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock useIntegrationStatus to avoid window.kg.invoke calls
vi.mock('../../../src/renderer/src/hooks/app/useIntegrationStatus', () => ({
  useIntegrationStatus: vi.fn(),
}));

import { useSettings } from '../../../src/renderer/src/hooks/app/useSettings';
import { useSettingsSearch } from '../../../src/renderer/src/hooks/ui/useSettingsSearch';
import { useIntegrationStatus } from '../../../src/renderer/src/hooks/app/useIntegrationStatus';

import {
  resetHiddenSourcesForTests as resetHiddenSourcesForListTests,
  setHiddenSourcesForTests as setHiddenSourcesForListTests,
} from '../../../src/renderer/src/hooks/app/useHiddenSources';

// Story 89.2 (AD-31): these tests pin today's behaviour, so they run with the
// hidden-sources list inactive; list-active tests switch it back on.
beforeEach(() => {
  setHiddenSourcesForListTests([]);
});
afterEach(() => {
  resetHiddenSourcesForListTests();
});

describe('useSettingsLogic', () => {
  const mockSettings = {
    theme: 'light',
    notifications: true,
    autoSync: false,
  };

  const mockUpdateSetting = vi.fn();
  const mockShowMessage = vi.fn();
  const mockSetThemeMode = vi.fn();
  const mockInvoke = vi.fn();
  const mockConnectIntegration = vi.fn().mockResolvedValue(undefined);
  const mockDisconnectIntegration = vi.fn().mockResolvedValue(undefined);
  const mockRefreshIntegration = vi.fn().mockResolvedValue(undefined);
  const mockLoadAllStatuses = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    vi.clearAllMocks();

    // Mock window.kg.invoke for analytics tracking
    Object.defineProperty(window, 'kg', {
      value: { invoke: mockInvoke },
      writable: true,
      configurable: true,
    });

    (useSettings as any).mockReturnValue({
      settings: mockSettings,
      isLoading: false,
      isSaving: false,
      updateSetting: mockUpdateSetting,
      showMessage: mockShowMessage,
    });

    (useSettingsSearch as any).mockReturnValue({
      searchQuery: '',
      searchResults: [],
      handleSearch: vi.fn(),
      activeTabIds: [],
    });

    (useIntegrationStatus as any).mockReturnValue({
      gmailStatus: { connected: false },
      linkedinStatus: { connected: false },
      macContactsStatus: { connected: false },
      connectIntegration: mockConnectIntegration,
      disconnectIntegration: mockDisconnectIntegration,
      refreshIntegration: mockRefreshIntegration,
      loadAllStatuses: mockLoadAllStatuses,
    });
  });

  it('should initialize with correct default state', () => {
    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    expect(result.current.activeTab).toBe('general');
    expect(result.current.settings).toEqual(mockSettings);
  });

  it('should change active tab', () => {
    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    act(() => {
      result.current.setActiveTab('privacy');
    });

    expect(result.current.activeTab).toBe('privacy');
    expect(mockInvoke).toHaveBeenCalledWith('analytics:track', {
      event: 'settings_tab_changed',
      properties: { from: 'general', to: 'privacy' },
    });
  });

  it('should load integration statuses on mount', async () => {
    renderHook(() => useSettingsLogic('light', mockSetThemeMode));

    await waitFor(() => {
      expect(mockLoadAllStatuses).toHaveBeenCalled();
    });
  });

  it('should update setting and track event', () => {
    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    act(() => {
      result.current.updateSetting('notifications', false);
    });

    expect(mockUpdateSetting).toHaveBeenCalledWith('notifications', false);
    expect(mockInvoke).toHaveBeenCalledWith('analytics:track', {
      event: 'setting_changed',
      properties: { setting: 'notifications', value: false },
    });
  });

  it('should change theme mode and track event', () => {
    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    act(() => {
      result.current.setThemeMode('dark');
    });

    expect(mockSetThemeMode).toHaveBeenCalledWith('dark');
    expect(mockInvoke).toHaveBeenCalledWith('analytics:track', {
      event: 'theme_changed',
      properties: { theme: 'dark' },
    });
  });

  it('should navigate to tab based on search results', async () => {
    (useSettingsSearch as any).mockReturnValue({
      searchQuery: 'privacy',
      searchResults: [{ section: 'Privacy', title: 'Data Privacy' }],
      handleSearch: vi.fn(),
      activeTabIds: ['privacy'],
    });

    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    await waitFor(() => {
      expect(result.current.activeTab).toBe('privacy');
    });
  });

  it('should provide integration services for all platforms', () => {
    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    // Outlook is always listed: its application ID is entered at connect time.
    expect(
      result.current.integrationServices.map((service) => service.id)
    ).toEqual(['gmail', 'linkedin', 'calendar', 'outlook']);
  });

  it('should include macOS Contacts on darwin platform', () => {
    const originalWindow = global.window;
    global.window = {
      ...originalWindow,
      kg: { invoke: mockInvoke },
      electron: {
        ...originalWindow?.electron,
        platform: 'darwin',
      },
    } as any;

    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    expect(
      result.current.integrationServices.map((service) => service.id)
    ).toEqual(['gmail', 'linkedin', 'macContacts', 'calendar', 'outlook']);

    global.window = originalWindow;
  });

  it.each([
    ['null (not loaded yet)', null, { connected: false }],
    [
      'configured: false',
      { configured: false, connected: false },
      { configured: false, connected: false },
    ],
    ['configured absent', { connected: false }, { connected: false }],
  ])(
    'shows a disconnected Outlook card when outlookStatus is %s',
    (_label, outlookStatus, expectedStatus) => {
      (useIntegrationStatus as any).mockReturnValue({
        gmailStatus: { connected: false },
        linkedinStatus: { connected: false },
        macContactsStatus: { connected: false },
        outlookStatus,
        connectIntegration: mockConnectIntegration,
        disconnectIntegration: mockDisconnectIntegration,
        refreshIntegration: mockRefreshIntegration,
        loadAllStatuses: mockLoadAllStatuses,
      });

      const { result } = renderHook(() =>
        useSettingsLogic('light', mockSetThemeMode)
      );

      expect(
        result.current.integrationServices.find(
          (service) => service.id === 'outlook'
        )?.status
      ).toEqual(expectedStatus);
    }
  );

  it('keeps a connected Outlook card when the build is unconfigured', () => {
    // Connected, then the application ID went missing: the card stays so the
    // account can still be disconnected and its consent withdrawn.
    (useIntegrationStatus as any).mockReturnValue({
      gmailStatus: { connected: false },
      linkedinStatus: { connected: false },
      macContactsStatus: { connected: false },
      outlookStatus: {
        configured: false,
        connected: true,
        email: 'ada@contoso.com',
      },
      connectIntegration: mockConnectIntegration,
      disconnectIntegration: mockDisconnectIntegration,
      refreshIntegration: mockRefreshIntegration,
      loadAllStatuses: mockLoadAllStatuses,
    });

    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    const outlook = result.current.integrationServices.find(
      (service) => service.id === 'outlook'
    );
    expect(outlook?.status).toEqual({
      configured: false,
      connected: true,
      email: 'ada@contoso.com',
    });
  });

  it('feeds a configured Outlook card from useIntegrationStatus().outlookStatus', () => {
    (useIntegrationStatus as any).mockReturnValue({
      gmailStatus: { connected: false },
      linkedinStatus: { connected: false },
      macContactsStatus: { connected: false },
      outlookStatus: {
        configured: true,
        connected: true,
        email: 'ada@contoso.com',
      },
      connectIntegration: mockConnectIntegration,
      disconnectIntegration: mockDisconnectIntegration,
      refreshIntegration: mockRefreshIntegration,
      loadAllStatuses: mockLoadAllStatuses,
    });

    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    const outlook = result.current.integrationServices.find(
      (service) => service.id === 'outlook'
    );
    expect(outlook?.status).toEqual({
      configured: true,
      connected: true,
      email: 'ada@contoso.com',
    });
    // A distinct icon — not Gmail's Mail glyph.
    const gmail = result.current.integrationServices.find(
      (service) => service.id === 'gmail'
    );
    expect(outlook?.icon).not.toBe(gmail?.icon);
    expect(outlook?.name).toBe('Outlook');
    expect(outlook?.description).toMatch(/Microsoft 365/);
    expect(outlook?.description).toMatch(/read-only/);
  });

  it('should handle integration connection', async () => {
    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    await act(async () => {
      await result.current.integrationActions.onConnect('gmail');
    });

    // connectIntegration comes from useIntegrationStatus mock
    expect(mockConnectIntegration).toHaveBeenCalledWith('gmail');
  });

  // DW-252 — a grant from the connect disclosure refreshes the consent
  // snapshot the Integrations cards are stamped from.
  it('wires onConsentGranted to the consent snapshot refresh', async () => {
    const mockRefreshConsentStatus = vi.fn().mockResolvedValue(undefined);
    (useIntegrationStatus as any).mockReturnValue({
      ...(useIntegrationStatus as any)(),
      refreshConsentStatus: mockRefreshConsentStatus,
    });
    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    await act(async () => {
      await result.current.integrationActions.onConsentGranted?.();
    });

    expect(mockRefreshConsentStatus).toHaveBeenCalledTimes(1);
  });

  it('should handle integration disconnection', async () => {
    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    await act(async () => {
      await result.current.integrationActions.onDisconnect('gmail');
    });

    // disconnectIntegration comes from useIntegrationStatus mock
    expect(mockDisconnectIntegration).toHaveBeenCalledWith('gmail');
  });

  it('should reflect loading state from useSettings', () => {
    (useSettings as any).mockReturnValue({
      ...((useSettings as any)() || {}),
      isLoading: true,
    });

    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    expect(result.current.isLoading).toBe(true);
  });

  it('should reflect saving state from useSettings', () => {
    (useSettings as any).mockReturnValue({
      settings: mockSettings,
      isLoading: false,
      isSaving: true,
      updateSetting: mockUpdateSetting,
      showMessage: mockShowMessage,
    });

    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    expect(result.current.isSaving).toBe(true);
    // DW-221: messages are toasts; nothing stored is passed through.
    expect(result.current).not.toHaveProperty('saveMessage');
  });

  it('should reflect integration status from useIntegrationStatus', () => {
    const gmailStatus = { connected: true, email: 'test@gmail.com' };
    const linkedinStatus = { connected: true, profile: 'linkedin.com/in/test' };

    // Integration status comes from useIntegrationStatus, not useSettings
    (useIntegrationStatus as any).mockReturnValue({
      gmailStatus,
      linkedinStatus,
      macContactsStatus: { connected: false },
      connectIntegration: mockConnectIntegration,
      disconnectIntegration: mockDisconnectIntegration,
      refreshIntegration: vi.fn(),
      loadAllStatuses: vi.fn(),
    });

    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    expect(result.current.gmailStatus).toEqual(gmailStatus);
    expect(result.current.linkedinStatus).toEqual(linkedinStatus);
  });

  it('should pass search query and results', () => {
    const mockSearchQuery = 'test query';
    const mockSearchResults = [{ section: 'General', title: 'Test Result' }];

    (useSettingsSearch as any).mockReturnValue({
      searchQuery: mockSearchQuery,
      searchResults: mockSearchResults,
      handleSearch: vi.fn(),
      activeTabIds: [],
    });

    const { result } = renderHook(() =>
      useSettingsLogic('light', mockSetThemeMode)
    );

    expect(result.current.searchQuery).toBe(mockSearchQuery);
    expect(result.current.searchResults).toEqual(mockSearchResults);
  });

  // Story 89.2 (AD-31): with the list active, no hidden card and no search
  // item named after a hidden source is offered.
  describe('hidden sources (Story 89.2)', () => {
    const searchItemIds = (): string[] =>
      (useSettingsSearch as any).mock.calls
        .at(-1)[0]
        .map((item: { id: string }) => item.id);

    it('offers no hidden card or search item while the list is active', () => {
      setHiddenSourcesForListTests([
        'gmail',
        'linkedin',
        'calendar',
        'outlook',
      ]);
      const { result } = renderHook(() =>
        useSettingsLogic('light', mockSetThemeMode)
      );

      const ids = result.current.integrationServices.map((s) => s.id);
      for (const hidden of ['gmail', 'linkedin', 'calendar', 'outlook']) {
        expect(ids).not.toContain(hidden);
        expect(searchItemIds()).not.toContain(hidden);
      }
      expect(searchItemIds()).not.toContain('capture-health');
      expect(searchItemIds()).toContain('apple-contacts');
    });

    it('offers them while the list is inactive', () => {
      const { result } = renderHook(() =>
        useSettingsLogic('light', mockSetThemeMode)
      );

      const ids = result.current.integrationServices.map((s) => s.id);
      expect(ids).toEqual(
        expect.arrayContaining(['gmail', 'linkedin', 'calendar', 'outlook'])
      );
      expect(searchItemIds()).toEqual(
        expect.arrayContaining(['gmail', 'linkedin', 'capture-health'])
      );
    });
  });
});
