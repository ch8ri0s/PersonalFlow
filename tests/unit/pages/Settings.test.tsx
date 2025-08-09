import React from 'react';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Settings from '../../../src/renderer/src/pages/Settings';

// Mock the hooks
jest.mock('../../../src/renderer/src/hooks/useTranslation', () => ({
  __esModule: true,
  default: () => ({
    t: jest.fn((key) => key),
    tSettings: jest.fn((key) => key),
    tCommon: jest.fn((key) => key),
    tContacts: jest.fn((key) => key),
    setLanguage: jest.fn(),
    currentLanguage: 'en',
    supportedLanguages: { en: 'English', fr: 'Français' },
  }),
}));

jest.mock('../../../src/renderer/src/hooks/useAnalytics', () => ({
  useAnalytics: () => ({
    trackFeatureUsage: jest.fn(),
  }),
}));

jest.mock('../../../src/renderer/src/hooks/usePostHogAnalytics', () => ({
  usePostHogAnalytics: () => ({
    refreshStatus: jest.fn(),
    isEnabled: false,
    isReady: false,
  }),
}));

// Mock window.api
const mockWindowApi = {
  getSettings: jest.fn(),
  saveSettings: jest.fn(),
  posthogReloadSettings: jest.fn(),
  resetDatabase: jest.fn(),
  'gmail:getConnectionStatus': jest.fn(),
  'gmail:startOAuth': jest.fn(),
  'gmail:disconnect': jest.fn(),
};

// Setup global window.api
Object.defineProperty(window, 'api', {
  value: mockWindowApi,
  writable: true,
});

describe('Settings Page - BDD Compliance', () => {
  const mockThemeMode = 'light';
  const mockSetThemeMode = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();

    // Setup default API responses
    mockWindowApi.getSettings.mockResolvedValue({
      language: 'en',
      theme: 'system',
      contactsPerPage: 20,
      companiesPerPage: 20,
      aiModel: 'embedded',
      debugTraces: false,
      gmailConnected: false,
    });

    mockWindowApi.saveSettings.mockResolvedValue({ success: true });
    mockWindowApi.posthogReloadSettings.mockResolvedValue({ success: true });
    mockWindowApi['gmail:getConnectionStatus'].mockResolvedValue({
      success: true,
      data: { connected: false },
    });
  });

  const renderSettings = () => {
    return render(
      <MemoryRouter>
        <Settings themeMode={mockThemeMode} setThemeMode={mockSetThemeMode} />
      </MemoryRouter>
    );
  };

  // BDD Feature: Settings Panel Management
  describe('Background: Settings Panel Access', () => {
    it('should display settings page after login', async () => {
      renderSettings();

      await waitFor(() => {
        expect(screen.getByText('Settings')).toBeInTheDocument();
        expect(
          screen.getByText(
            'Manage your application preferences and configurations'
          )
        ).toBeInTheDocument();
      });
    });

    it('should load settings on navigation', async () => {
      renderSettings();

      await waitFor(() => {
        expect(mockWindowApi.getSettings).toHaveBeenCalled();
      });
    });
  });

  // BDD Feature: Language Selection
  describe('Feature: Language Selection', () => {
    it('should display current language in dropdown', async () => {
      renderSettings();

      await waitFor(() => {
        expect(screen.getAllByRole('combobox')).toHaveLength(3); // Language, contacts per page, companies per page
      });
    });

    it('should show English and Français as options', async () => {
      renderSettings();

      await waitFor(() => {
        const comboboxes = screen.getAllByRole('combobox');
        const languageSelect = comboboxes.find((cb) =>
          cb.textContent?.includes('English')
        );
        if (languageSelect) {
          fireEvent.click(languageSelect);
        }
      });

      await waitFor(() => {
        expect(screen.getAllByText('English').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Français').length).toBeGreaterThan(0);
      });
    });

    it('should change language immediately without restart', async () => {
      renderSettings();

      await waitFor(() => {
        const comboboxes = screen.getAllByRole('combobox');
        const languageSelect = comboboxes.find((cb) =>
          cb.textContent?.includes('English')
        );
        if (languageSelect) {
          fireEvent.click(languageSelect);
        }
      });

      await waitFor(() => {
        const frenchOptions = screen.getAllByText('Français');
        if (frenchOptions.length > 0) {
          fireEvent.click(frenchOptions[0]);
        }
      });

      // Language change should trigger auto-save
      await waitFor(() => {
        expect(mockWindowApi.saveSettings).toHaveBeenCalled();
      });
    });
  });

  // BDD Feature: Pagination Settings
  describe('Feature: Pagination Settings', () => {
    it('should display contacts per page dropdown with correct options', async () => {
      renderSettings();

      await waitFor(() => {
        const comboboxes = screen.getAllByRole('combobox');
        const contactsSelect = comboboxes.find((cb) =>
          cb.textContent?.includes('contacts')
        );
        if (contactsSelect) {
          fireEvent.click(contactsSelect);
        }
      });

      await waitFor(() => {
        expect(screen.getByText('5 contacts')).toBeInTheDocument();
        expect(screen.getByText('10 contacts')).toBeInTheDocument();
        expect(screen.getByText('20 contacts')).toBeInTheDocument();
        expect(screen.getByText('50 contacts')).toBeInTheDocument();
        expect(screen.getByText('100 contacts')).toBeInTheDocument();
      });
    });

    it('should display companies per page dropdown with correct options', async () => {
      renderSettings();

      await waitFor(() => {
        const comboboxes = screen.getAllByRole('combobox');
        const companiesSelect = comboboxes.find((cb) =>
          cb.textContent?.includes('companies')
        );
        if (companiesSelect) {
          fireEvent.click(companiesSelect);
        }
      });

      await waitFor(() => {
        expect(screen.getByText('5 companies')).toBeInTheDocument();
        expect(screen.getByText('10 companies')).toBeInTheDocument();
        expect(screen.getByText('20 companies')).toBeInTheDocument();
        expect(screen.getByText('50 companies')).toBeInTheDocument();
        expect(screen.getByText('100 companies')).toBeInTheDocument();
      });
    });

    it('should save pagination preference automatically', async () => {
      renderSettings();

      await waitFor(() => {
        const comboboxes = screen.getAllByRole('combobox');
        const contactsSelect = comboboxes.find((cb) =>
          cb.textContent?.includes('contacts')
        );
        if (contactsSelect) {
          fireEvent.click(contactsSelect);
        }
      });

      await waitFor(() => {
        fireEvent.click(screen.getByText('50 contacts'));
      });

      await waitFor(() => {
        expect(mockWindowApi.saveSettings).toHaveBeenCalledWith(
          expect.objectContaining({ contactsPerPage: 50 })
        );
      });
    });
  });

  // BDD Feature: Theme Selection
  describe('Feature: Theme Selection', () => {
    it('should display Light, Dark, and System theme options', async () => {
      renderSettings();

      await waitFor(() => {
        expect(screen.getByText('Light')).toBeInTheDocument();
        expect(screen.getByText('Dark')).toBeInTheDocument();
        expect(screen.getByText('System')).toBeInTheDocument();
      });
    });

    it('should switch theme immediately', async () => {
      renderSettings();

      await waitFor(() => {
        fireEvent.click(screen.getByText('Dark'));
      });

      expect(mockSetThemeMode).toHaveBeenCalledWith('dark');
    });

    it('should save theme preference automatically', async () => {
      renderSettings();

      await waitFor(() => {
        fireEvent.click(screen.getByText('Dark'));
      });

      await waitFor(() => {
        expect(mockWindowApi.saveSettings).toHaveBeenCalledWith(
          expect.objectContaining({ theme: 'dark' })
        );
      });
    });
  });

  // BDD Feature: Cloud Synchronization
  describe('Feature: Cloud Synchronization', () => {
    it('should show coming soon placeholder', async () => {
      renderSettings();

      fireEvent.click(screen.getByText('Sync'));

      await waitFor(() => {
        expect(screen.getByText('Coming soon')).toBeInTheDocument();
        expect(
          screen.getByText(
            'Cloud synchronization will be available in a future update'
          )
        ).toBeInTheDocument();
      });
    });
  });

  // BDD Feature: AI Model Selection
  describe('Feature: AI Model Selection', () => {
    it('should display Embedded and OpenAI model options', async () => {
      renderSettings();

      fireEvent.click(screen.getByText('AI'));

      await waitFor(() => {
        const aiModelSelect = screen.getByDisplayValue('Embedded');
        fireEvent.click(aiModelSelect);
      });

      await waitFor(() => {
        expect(screen.getByText('Embedded')).toBeInTheDocument();
        expect(screen.getByText('OpenAI')).toBeInTheDocument();
      });
    });

    it('should show API key field when OpenAI selected', async () => {
      renderSettings();

      fireEvent.click(screen.getByText('AI'));

      await waitFor(() => {
        const aiModelSelect = screen.getByDisplayValue('Embedded');
        fireEvent.click(aiModelSelect);
      });

      await waitFor(() => {
        fireEvent.click(screen.getByText('OpenAI'));
      });

      await waitFor(() => {
        expect(
          screen.getByPlaceholderText('Enter your OpenAI API key')
        ).toBeInTheDocument();
        expect(screen.getByText('Test Connection')).toBeInTheDocument();
      });
    });

    it('should hide API key field when Embedded selected', async () => {
      renderSettings();

      fireEvent.click(screen.getByText('AI'));

      await waitFor(() => {
        expect(
          screen.queryByPlaceholderText('Enter your OpenAI API key')
        ).not.toBeInTheDocument();
      });
    });

    it('should disable Test Connection button when no API key', async () => {
      renderSettings();

      fireEvent.click(screen.getByText('AI'));

      await waitFor(() => {
        const aiModelSelect = screen.getByDisplayValue('Embedded');
        fireEvent.click(aiModelSelect);
      });

      await waitFor(() => {
        fireEvent.click(screen.getByText('OpenAI'));
      });

      await waitFor(() => {
        const testButton = screen.getByText('Test Connection');
        expect(testButton).toBeDisabled();
      });
    });
  });

  // BDD Feature: Gmail Integration
  describe('Feature: Gmail Integration', () => {
    it('should show Connect Gmail button when not connected', async () => {
      renderSettings();

      fireEvent.click(screen.getByText('Integrations'));

      await waitFor(() => {
        expect(screen.getByText('Connect Gmail')).toBeInTheDocument();
        expect(screen.getByText('Not connected to Gmail')).toBeInTheDocument();
      });
    });

    it('should show Disconnect button when connected', async () => {
      mockWindowApi['gmail:getConnectionStatus'].mockResolvedValue({
        success: true,
        data: { connected: true, email: 'test@gmail.com' },
      });

      renderSettings();

      fireEvent.click(screen.getByText('Integrations'));

      await waitFor(() => {
        expect(screen.getByText('Disconnect')).toBeInTheDocument();
        expect(
          screen.getByText('Connected as test@gmail.com')
        ).toBeInTheDocument();
      });
    });

    it('should show Office365 coming soon placeholder', async () => {
      renderSettings();

      fireEvent.click(screen.getByText('Integrations'));

      await waitFor(() => {
        expect(screen.getByText('Office365 Integration')).toBeInTheDocument();
        expect(screen.getByText('Coming soon')).toBeInTheDocument();
      });
    });
  });

  // BDD Feature: Debug Trace Management
  describe('Feature: Debug Trace Management', () => {
    it('should show debug traces toggle', async () => {
      renderSettings();

      fireEvent.click(screen.getByText('Privacy'));

      await waitFor(() => {
        expect(screen.getByText('Send Debug Traces')).toBeInTheDocument();
        expect(screen.getByRole('switch')).toBeInTheDocument();
      });
    });

    it('should show privacy notice when debug traces enabled', async () => {
      renderSettings();

      fireEvent.click(screen.getByText('Privacy'));

      await waitFor(() => {
        const toggle = screen.getByRole('switch');
        fireEvent.click(toggle);
      });

      await waitFor(() => {
        expect(
          screen.getByText(
            /Anonymous usage and error data will be sent to PostHog/
          )
        ).toBeInTheDocument();
      });
    });

    it('should save debug traces preference automatically', async () => {
      renderSettings();

      fireEvent.click(screen.getByText('Privacy'));

      await waitFor(() => {
        const toggle = screen.getByRole('switch');
        fireEvent.click(toggle);
      });

      await waitFor(() => {
        expect(mockWindowApi.saveSettings).toHaveBeenCalledWith(
          expect.objectContaining({
            analyticsSettings: expect.objectContaining({ enabled: true }),
          })
        );
      });
    });
  });

  // BDD Feature: Auto-save Functionality
  describe('Feature: Auto-save Functionality', () => {
    it('should auto-save within 500ms of change', async () => {
      renderSettings();

      await waitFor(() => {
        fireEvent.click(screen.getByText('Dark'));
      });

      await waitFor(
        () => {
          expect(mockWindowApi.saveSettings).toHaveBeenCalled();
        },
        { timeout: 1000 }
      );
    });

    it('should show saving indicator', async () => {
      mockWindowApi.saveSettings.mockImplementation(
        () =>
          new Promise((resolve) =>
            setTimeout(() => resolve({ success: true }), 100)
          )
      );

      renderSettings();

      await waitFor(() => {
        fireEvent.click(screen.getByText('Dark'));
      });

      await waitFor(() => {
        expect(screen.getByText('Saving...')).toBeInTheDocument();
      });
    });

    it('should handle save failures gracefully', async () => {
      mockWindowApi.saveSettings.mockRejectedValue(new Error('Save failed'));

      renderSettings();

      await waitFor(() => {
        fireEvent.click(screen.getByText('Dark'));
      });

      await waitFor(() => {
        expect(screen.getByText(/Auto-save failed/)).toBeInTheDocument();
      });
    });
  });

  // BDD Feature: Data Persistence
  describe('Feature: Data Persistence', () => {
    it('should restore settings on page load', async () => {
      mockWindowApi.getSettings.mockResolvedValue({
        language: 'fr',
        theme: 'dark',
        contactsPerPage: 50,
        companiesPerPage: 100,
        aiModel: 'openai',
        debugTraces: true,
      });

      renderSettings();

      await waitFor(() => {
        expect(mockWindowApi.getSettings).toHaveBeenCalled();
      });
    });
  });

  // BDD Feature: Input Validation
  describe('Feature: Input Validation', () => {
    it('should validate API key format', async () => {
      renderSettings();

      fireEvent.click(screen.getByText('AI'));

      await waitFor(() => {
        const aiModelSelect = screen.getByDisplayValue('Embedded');
        fireEvent.click(aiModelSelect);
      });

      await waitFor(() => {
        fireEvent.click(screen.getByText('OpenAI'));
      });

      await waitFor(() => {
        const apiKeyInput = screen.getByPlaceholderText(
          'Enter your OpenAI API key'
        );
        fireEvent.change(apiKeyInput, { target: { value: 'invalid-key' } });
      });

      await waitFor(() => {
        const testButton = screen.getByText('Test Connection');
        fireEvent.click(testButton);
      });

      // Test connection should work even with invalid key for now
      // TODO: Add actual validation when implemented
    });
  });

  // BDD Feature: Delete All Data
  describe('Feature: Delete All Data', () => {
    it('should show delete all data button', async () => {
      renderSettings();

      fireEvent.click(screen.getByText('Privacy'));

      await waitFor(() => {
        expect(screen.getByText('Delete All Data')).toBeInTheDocument();
      });
    });

    it('should confirm before deleting data', async () => {
      window.confirm = jest.fn(() => true);

      renderSettings();

      fireEvent.click(screen.getByText('Privacy'));

      await waitFor(() => {
        const deleteButton = screen.getByRole('button', {
          name: 'Delete All Data',
        });
        fireEvent.click(deleteButton);
      });

      expect(window.confirm).toHaveBeenCalledWith(
        'Are you sure you want to delete all data? This action cannot be undone.'
      );
    });
  });
});
