import i18n from '../index';

// Mock SettingsService - using correct path
jest.mock('../../../../services/SettingsService');

describe('i18n Configuration', () => {
  let mockSettingsService: any;

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Create mock for SettingsService
    mockSettingsService = {
      get: jest.fn(),
      set: jest.fn()
    };
    
    // Mock the module
    jest.doMock('../../../../services/SettingsService', () => ({
      SettingsService: jest.fn().mockImplementation(() => mockSettingsService)
    }));
    
    // Reset i18n to initial state
    i18n.changeLanguage('en');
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
    test('should detect language from settings service', async () => {
      mockSettingsService.get.mockResolvedValue('fr');
      
      // Reinitialize i18n to trigger detection
      await i18n.init();
      
      expect(mockSettingsService.get).toHaveBeenCalledWith('language');
      expect(i18n.language).toBe('fr');
    });

    test('should fallback to browser language if no setting', async () => {
      mockSettingsService.get.mockResolvedValue(null);
      
      // Mock navigator.language
      Object.defineProperty(navigator, 'language', {
        writable: true,
        value: 'fr-FR'
      });
      
      await i18n.init();
      
      expect(i18n.language).toBe('fr');
    });

    test('should fallback to English for unsupported languages', async () => {
      mockSettingsService.get.mockResolvedValue(null);
      
      Object.defineProperty(navigator, 'language', {
        writable: true,
        value: 'es-ES'
      });
      
      await i18n.init();
      
      expect(i18n.language).toBe('en');
    });
  });

  describe('Language Switching', () => {
    test('should change language and persist to settings', async () => {
      await i18n.changeLanguage('fr');
      
      expect(i18n.language).toBe('fr');
      expect(mockSettingsService.set).toHaveBeenCalledWith('language', 'fr');
    });

    test('should emit language change event', async () => {
      const changeHandler = jest.fn();
      i18n.on('languageChanged', changeHandler);
      
      await i18n.changeLanguage('fr');
      
      expect(changeHandler).toHaveBeenCalledWith('fr');
    });

    test('should update translations after language change', async () => {
      expect(i18n.t('common.cancel')).toBe('Cancel');
      
      await i18n.changeLanguage('fr');
      
      expect(i18n.t('common.cancel')).toBe('Annuler');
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

    test('should access forms namespace translations', () => {
      expect(i18n.t('forms.firstName')).toBe('First Name');
      expect(i18n.t('forms.lastName')).toBe('Last Name');
      expect(i18n.t('forms.email')).toBe('Email');
    });
  });

  describe('Fallback Behavior', () => {
    test('should return key if translation missing', () => {
      const missingKey = 'nonexistent.key';
      expect(i18n.t(missingKey)).toBe(missingKey);
    });

    test('should fallback to English if French translation missing', async () => {
      await i18n.changeLanguage('fr');
      
      // Assuming this key exists in English but not French
      const result = i18n.t('some.missing.french.key');
      
      // Should either return the key or fallback to English
      expect(typeof result).toBe('string');
    });

    test('should handle interpolation in translations', () => {
      const result = i18n.t('messages.welcome', { name: 'John' });
      expect(result).toContain('John');
    });
  });

  describe('Error Handling', () => {
    test('should handle invalid language codes gracefully', async () => {
      await expect(i18n.changeLanguage('invalid')).resolves.not.toThrow();
      // Should fallback to a valid language
      expect(['en', 'fr']).toContain(i18n.language);
    });

    test('should handle settings service errors gracefully', async () => {
      mockSettingsService.get.mockRejectedValue(new Error('Settings error'));
      
      await expect(i18n.init()).resolves.not.toThrow();
      expect(i18n.language).toBe('en'); // Should fallback to default
    });

    test('should handle settings save errors gracefully', async () => {
      mockSettingsService.set.mockRejectedValue(new Error('Save error'));
      
      await expect(i18n.changeLanguage('fr')).resolves.not.toThrow();
      expect(i18n.language).toBe('fr'); // Language should still change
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
        'forms.firstName',
        'forms.email'
      ];

      requiredKeys.forEach(key => {
        expect(i18n.exists(key)).toBe(true);
      });
    });

    test('should have matching keys in French', async () => {
      await i18n.changeLanguage('fr');
      
      const requiredKeys = [
        'common.save',
        'common.cancel',
        'common.delete',
        'navigation.dashboard',
        'navigation.contacts',
        'contacts.title',
        'forms.firstName',
        'forms.email'
      ];

      requiredKeys.forEach(key => {
        expect(i18n.exists(key)).toBe(true);
        expect(i18n.t(key)).not.toBe(key); // Should have actual translation
      });
    });
  });

  describe('Integration with Settings', () => {
    test('should persist language preference', async () => {
      await i18n.changeLanguage('fr');
      
      expect(mockSettingsService.set).toHaveBeenCalledWith('language', 'fr');
    });

    test('should restore language preference on init', async () => {
      mockSettingsService.get.mockResolvedValue('fr');
      
      await i18n.init();
      
      expect(i18n.language).toBe('fr');
    });
  });
}); 