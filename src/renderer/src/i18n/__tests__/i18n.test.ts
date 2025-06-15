import i18n, { changeLanguage, getCurrentLanguage, initializeLanguageFromSettings } from '../index';

// TypeScript interface for window.api
declare global {
  interface Window {
    api?: {
      saveSettings: (settings: any) => Promise<void>;
      getSettings: () => Promise<any>;
    };
  }
}

// Mock window.api for Electron context
const mockWindowApi = {
  saveSettings: jest.fn(),
  getSettings: jest.fn()
};

// Setup global window mock
Object.defineProperty(window, 'api', {
  value: mockWindowApi,
  writable: true
});

describe('i18n Configuration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    
    // Reset i18n to initial state
    i18n.changeLanguage('en');
    
    // Reset window.api mocks
    mockWindowApi.saveSettings.mockResolvedValue(undefined);
    mockWindowApi.getSettings.mockResolvedValue({});
  });

  describe('Initialization', () => {
    test('should initialize with default language (en)', () => {
      expect(i18n.language).toBe('en');
      expect(i18n.isInitialized).toBe(true);
    });

    test('should load English translations', () => {
      expect(i18n.exists('common.save')).toBe(true);
      expect(i18n.t('common.save')).toBe('Save');
    });

    test('should load French translations', async () => {
      await i18n.changeLanguage('fr');
      expect(i18n.t('common.save')).toBe('Enregistrer');
    });
  });

  describe('Language Detection', () => {
    test('should detect language from settings via window.api', async () => {
      mockWindowApi.getSettings.mockResolvedValue({ language: 'fr' });
      
      await initializeLanguageFromSettings();
      
      expect(mockWindowApi.getSettings).toHaveBeenCalled();
      expect(i18n.language).toBe('fr');
    });

    test('should fallback to current language if no setting', async () => {
      mockWindowApi.getSettings.mockResolvedValue({});
      
      const initialLanguage = i18n.language;
      await initializeLanguageFromSettings();
      
      expect(i18n.language).toBe(initialLanguage);
    });

    test('should handle settings service errors gracefully', async () => {
      mockWindowApi.getSettings.mockRejectedValue(new Error('Settings error'));
      
      await expect(initializeLanguageFromSettings()).resolves.not.toThrow();
      expect(i18n.language).toBe('en'); // Should stay at current language
    });

    test('should ignore invalid language codes', async () => {
      mockWindowApi.getSettings.mockResolvedValue({ language: 'invalid' });
      
      const initialLanguage = i18n.language;
      await initializeLanguageFromSettings();
      
      expect(i18n.language).toBe(initialLanguage); // Should not change
    });
  });

  describe('Language Switching', () => {
    test('should change language and persist to settings', async () => {
      const result = await changeLanguage('fr');
      
      expect(result).toBe(true);
      expect(i18n.language).toBe('fr');
      expect(mockWindowApi.saveSettings).toHaveBeenCalledWith({ language: 'fr' });
    });

    test('should emit language change event', async () => {
      const changeHandler = jest.fn();
      i18n.on('languageChanged', changeHandler);
      
      await changeLanguage('fr');
      
      expect(changeHandler).toHaveBeenCalledWith('fr');
      
      // Clean up event listener
      i18n.off('languageChanged', changeHandler);
    });

    test('should update translations after language change', async () => {
      expect(i18n.t('common.cancel')).toBe('Cancel');
      
      await changeLanguage('fr');
      
      expect(i18n.t('common.cancel')).toBe('Annuler');
    });

    test('should handle settings save errors gracefully', async () => {
      mockWindowApi.saveSettings.mockRejectedValue(new Error('Save error'));
      
      const result = await changeLanguage('fr');
      
      expect(result).toBe(false); // Should return false on error
      expect(i18n.language).toBe('fr'); // Language should still change in i18n
    });
  });

  describe('Translation Namespaces', () => {
    test('should access common namespace translations', () => {
      expect(i18n.t('common.save')).toBe('Save');
      expect(i18n.t('common.cancel')).toBe('Cancel');
      expect(i18n.t('common.delete')).toBe('Delete');
    });

    test('should access navigation namespace translations', () => {
      expect(i18n.t('navigation.dashboard')).toBe('Dashboard');
      expect(i18n.t('navigation.contacts')).toBe('Contacts');
      expect(i18n.t('navigation.organizations')).toBe('Organizations');
    });

    test('should access contacts namespace translations', () => {
      expect(i18n.t('contacts.title')).toBe('Contacts');
      expect(i18n.t('contacts.addContact')).toBe('Add Contact');
      expect(i18n.t('contacts.editContact')).toBe('Edit Contact');
    });

    test('should access forms and settings translations', () => {
      expect(i18n.t('contacts.firstName')).toBe('First Name');
      expect(i18n.t('contacts.lastName')).toBe('Last Name');
      expect(i18n.t('contacts.email')).toBe('Email');
      expect(i18n.t('settings.language')).toBe('Language');
    });
  });

  describe('Fallback Behavior', () => {
    test('should return key if translation missing', () => {
      const missingKey = 'nonexistent.key';
      expect(i18n.t(missingKey)).toBe(missingKey);
    });

    test('should fallback to English if French translation missing', async () => {
      await changeLanguage('fr');
      
      // Test with a key that might not exist in French
      const result = i18n.t('some.missing.french.key');
      
      // Should either return the key or fallback to English
      expect(typeof result).toBe('string');
    });

    test('should handle interpolation in translations', () => {
      // Using a translation that supports interpolation
      const result = i18n.t('contacts.modalDescription');
      expect(result).toContain('Create');
    });
  });

  describe('getCurrentLanguage helper', () => {
    test('should return current language', () => {
      expect(getCurrentLanguage()).toBe('en');
    });

    test('should return correct language after change', async () => {
      await changeLanguage('fr');
      expect(getCurrentLanguage()).toBe('fr');
    });

    test('should handle language codes with region', async () => {
      // Simulate browser language with region
      await i18n.changeLanguage('en-US');
      expect(getCurrentLanguage()).toBe('en');
    });

    test('should fallback to en for unsupported languages', async () => {
      await i18n.changeLanguage('es');
      expect(getCurrentLanguage()).toBe('en');
    });
  });

  describe('Resource Loading', () => {
    test('should have all required translation keys in English', () => {
      const requiredKeys = [
        'common.save',
        'common.cancel',
        'common.delete',
        'navigation.dashboard',
        'navigation.contacts',
        'contacts.title',
        'contacts.firstName',
        'contacts.email',
        'settings.language'
      ];

      requiredKeys.forEach(key => {
        expect(i18n.exists(key)).toBe(true);
        expect(i18n.t(key)).not.toBe(key); // Should have actual translation
      });
    });

    test('should have matching keys in French', async () => {
      await changeLanguage('fr');
      
      const requiredKeys = [
        'common.save',
        'common.cancel',
        'common.delete',
        'navigation.dashboard',
        'navigation.contacts',
        'contacts.title',
        'settings.language'
      ];

      requiredKeys.forEach(key => {
        expect(i18n.exists(key)).toBe(true);
        expect(i18n.t(key)).not.toBe(key); // Should have actual translation
      });
    });
  });

  describe('Integration with Window API', () => {
    test('should persist language preference via window.api', async () => {
      await changeLanguage('fr');
      
      expect(mockWindowApi.saveSettings).toHaveBeenCalledWith({ language: 'fr' });
    });

    test('should restore language preference from window.api', async () => {
      mockWindowApi.getSettings.mockResolvedValue({ language: 'fr' });
      
      await initializeLanguageFromSettings();
      
      expect(i18n.language).toBe('fr');
    });

    test('should work without window.api (non-Electron context)', async () => {
      // Temporarily remove window.api
      const originalApi = window.api;
      delete (window as any).api;
      
      const result = await changeLanguage('fr');
      
      expect(result).toBe(true);
      expect(i18n.language).toBe('fr');
      
      // Restore window.api
      (window as any).api = originalApi;
    });
  });

  describe('Error Handling', () => {
    test('should handle window.api not available', async () => {
      const originalApi = window.api;
      delete (window as any).api;
      
      await expect(initializeLanguageFromSettings()).resolves.not.toThrow();
      await expect(changeLanguage('fr')).resolves.not.toThrow();
      
      // Restore window.api
      (window as any).api = originalApi;
    });

    test('should handle malformed settings data', async () => {
      mockWindowApi.getSettings.mockResolvedValue(null);
      
      await expect(initializeLanguageFromSettings()).resolves.not.toThrow();
    });
  });
}); 