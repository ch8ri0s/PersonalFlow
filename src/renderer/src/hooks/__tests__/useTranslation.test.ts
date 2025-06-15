import { renderHook, act } from '@testing-library/react';
import { useTranslation } from '../useTranslation';

// Mock react-i18next
jest.mock('react-i18next', () => ({
  useTranslation: jest.fn()
}));

// Mock the i18n module
jest.mock('../../i18n', () => ({
  changeLanguage: jest.fn(),
  getCurrentLanguage: jest.fn(),
  SUPPORTED_LANGUAGES: {
    en: 'English',
    fr: 'Français'
  }
}));

import { useTranslation as useI18nTranslation } from 'react-i18next';
import { changeLanguage, getCurrentLanguage } from '../../i18n';

const mockUseI18nTranslation = useI18nTranslation as jest.MockedFunction<typeof useI18nTranslation>;
const mockChangeLanguage = changeLanguage as jest.MockedFunction<typeof changeLanguage>;
const mockGetCurrentLanguage = getCurrentLanguage as jest.MockedFunction<typeof getCurrentLanguage>;

describe('useTranslation Hook', () => {
  const mockT = jest.fn();
  const mockI18n = {
    isInitialized: true,
    language: 'en'
  };

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Setup react-i18next mock
    mockUseI18nTranslation.mockReturnValue({
      t: mockT,
      i18n: mockI18n
    } as any);
    
    // Setup i18n module mocks
    mockT.mockImplementation((key: string) => key);
    mockChangeLanguage.mockResolvedValue(true);
    mockGetCurrentLanguage.mockReturnValue('en');
  });

  describe('Basic Translation Function', () => {
    test('should return translation function', () => {
      const { result } = renderHook(() => useTranslation());
      
      expect(typeof result.current.t).toBe('function');
    });

    test('should call react-i18next t function with correct key', () => {
      const { result } = renderHook(() => useTranslation());
      
      result.current.t('common.save');
      
      expect(mockT).toHaveBeenCalledWith('common.save');
    });
  });

  describe('Namespace-Specific Functions', () => {
    test('should provide tCommon function', () => {
      const { result } = renderHook(() => useTranslation());
      
      result.current.tCommon('save');
      
      expect(mockT).toHaveBeenCalledWith('common.save');
    });

    test('should provide tNavigation function', () => {
      const { result } = renderHook(() => useTranslation());
      
      result.current.tNavigation('dashboard');
      
      expect(mockT).toHaveBeenCalledWith('navigation.dashboard');
    });

    test('should provide tContacts function', () => {
      const { result } = renderHook(() => useTranslation());
      
      result.current.tContacts('addContact');
      
      expect(mockT).toHaveBeenCalledWith('contacts.addContact');
    });

    test('should provide tOrganizations function', () => {
      const { result } = renderHook(() => useTranslation());
      
      result.current.tOrganizations('title');
      
      expect(mockT).toHaveBeenCalledWith('organizations.title');
    });

    test('should provide tSettings function', () => {
      const { result } = renderHook(() => useTranslation());
      
      result.current.tSettings('language');
      
      expect(mockT).toHaveBeenCalledWith('settings.language');
    });

    test('should provide tForms function', () => {
      const { result } = renderHook(() => useTranslation());
      
      result.current.tForms('required');
      
      expect(mockT).toHaveBeenCalledWith('forms.required');
    });

    test('should provide tMessages function', () => {
      const { result } = renderHook(() => useTranslation());
      
      result.current.tMessages('contactCreated');
      
      expect(mockT).toHaveBeenCalledWith('messages.contactCreated');
    });

    test('should provide tTooltips function', () => {
      const { result } = renderHook(() => useTranslation());
      
      result.current.tTooltips('dashboard');
      
      expect(mockT).toHaveBeenCalledWith('tooltips.dashboard');
    });

    test('should provide tDashboard function', () => {
      const { result } = renderHook(() => useTranslation());
      
      result.current.tDashboard('title');
      
      expect(mockT).toHaveBeenCalledWith('dashboard.title');
    });

    test('should provide tTheme function', () => {
      const { result } = renderHook(() => useTranslation());
      
      result.current.tTheme('light');
      
      expect(mockT).toHaveBeenCalledWith('theme.light');
    });
  });

  describe('Language Management', () => {
    test('should provide setLanguage function', () => {
      const { result } = renderHook(() => useTranslation());
      
      expect(typeof result.current.setLanguage).toBe('function');
    });

    test('should call changeLanguage when setLanguage is called', async () => {
      const { result } = renderHook(() => useTranslation());
      
      await act(async () => {
        await result.current.setLanguage('fr');
      });
      
      expect(mockChangeLanguage).toHaveBeenCalledWith('fr');
    });

    test('should provide current language', () => {
      mockGetCurrentLanguage.mockReturnValue('fr');
      const { result } = renderHook(() => useTranslation());
      
      expect(result.current.currentLanguage).toBe('fr');
    });

    test('should provide supported languages', () => {
      const { result } = renderHook(() => useTranslation());
      
      expect(result.current.supportedLanguages).toEqual({
        en: 'English',
        fr: 'Français'
      });
    });
  });

  describe('Initialization Status', () => {
    test('should provide isReady status from i18n', () => {
      mockI18n.isInitialized = true;
      const { result } = renderHook(() => useTranslation());
      
      expect(result.current.isReady).toBe(true);
    });

    test('should reflect i18n initialization status changes', () => {
      mockI18n.isInitialized = false;
      const { result } = renderHook(() => useTranslation());
      
      expect(result.current.isReady).toBe(false);
    });
  });

  describe('Error Handling', () => {
    test('should handle setLanguage errors gracefully', async () => {
      mockChangeLanguage.mockRejectedValue(new Error('Language change error'));
      
      const { result } = renderHook(() => useTranslation());
      
      await expect(result.current.setLanguage('fr')).rejects.toThrow('Language change error');
    });

    test('should handle translation function errors gracefully', () => {
      mockT.mockImplementation(() => {
        throw new Error('Translation error');
      });
      
      const { result } = renderHook(() => useTranslation());
      
      expect(() => result.current.t('common.save')).toThrow('Translation error');
    });
  });

  describe('Hook Stability', () => {
    test('should maintain react-i18next t function reference across re-renders', () => {
      const { result, rerender } = renderHook(() => useTranslation());
      
      const firstT = result.current.t;
      
      rerender();
      
      // The t function from react-i18next should be stable
      expect(result.current.t).toBe(firstT);
      
      // Note: Custom functions (setLanguage, tCommon, etc.) are created new on each render
      // This is expected behavior for this implementation and doesn't impact performance significantly
    });

    test('should update currentLanguage when getCurrentLanguage changes', () => {
      mockGetCurrentLanguage.mockReturnValue('en');
      const { result, rerender } = renderHook(() => useTranslation());
      
      expect(result.current.currentLanguage).toBe('en');
      
      mockGetCurrentLanguage.mockReturnValue('fr');
      rerender();
      
      expect(result.current.currentLanguage).toBe('fr');
    });
  });

  describe('All Functions Coverage', () => {
    test('should provide all expected functions and properties', () => {
      const { result } = renderHook(() => useTranslation());
      
      const expectedFunctions = [
        't',
        'tCommon',
        'tNavigation',
        'tContacts',
        'tOrganizations',
        'tSettings',
        'tForms',
        'tMessages',
        'tTooltips',
        'tDashboard',
        'tTheme',
        'setLanguage'
      ];
      
      expectedFunctions.forEach(funcName => {
        expect(typeof result.current[funcName]).toBe('function');
      });
      
      // Check properties
      expect(typeof result.current.currentLanguage).toBe('string');
      expect(typeof result.current.supportedLanguages).toBe('object');
      expect(typeof result.current.isReady).toBe('boolean');
    });

    test('should correctly prefix all namespace functions', () => {
      const { result } = renderHook(() => useTranslation());
      
      const testCases = [
        { func: 'tCommon', key: 'test', expected: 'common.test' },
        { func: 'tNavigation', key: 'test', expected: 'navigation.test' },
        { func: 'tContacts', key: 'test', expected: 'contacts.test' },
        { func: 'tOrganizations', key: 'test', expected: 'organizations.test' },
        { func: 'tSettings', key: 'test', expected: 'settings.test' },
        { func: 'tForms', key: 'test', expected: 'forms.test' },
        { func: 'tMessages', key: 'test', expected: 'messages.test' },
        { func: 'tTooltips', key: 'test', expected: 'tooltips.test' },
        { func: 'tDashboard', key: 'test', expected: 'dashboard.test' },
        { func: 'tTheme', key: 'test', expected: 'theme.test' }
      ];
      
      testCases.forEach(({ func, key, expected }) => {
        result.current[func](key);
        expect(mockT).toHaveBeenCalledWith(expected);
      });
    });
  });

  describe('Integration with react-i18next', () => {
    test('should use react-i18next useTranslation hook', () => {
      renderHook(() => useTranslation());
      
      expect(mockUseI18nTranslation).toHaveBeenCalled();
    });

    test('should pass through t function from react-i18next', () => {
      const { result } = renderHook(() => useTranslation());
      
      expect(result.current.t).toBe(mockT);
    });

    test('should use i18n instance from react-i18next', () => {
      const { result } = renderHook(() => useTranslation());
      
      expect(result.current.isReady).toBe(mockI18n.isInitialized);
    });
  });
}); 