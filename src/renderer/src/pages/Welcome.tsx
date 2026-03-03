// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, UserPlus, Globe, ChevronDown } from 'lucide-react';
import { useTranslation } from '../hooks/app/useTranslation';
import { useOnboarding } from '../hooks/app/useOnboarding';
import type { SupportedLanguage } from '../i18n';

/** Language option including "system" auto-detect */
type LanguageOption = SupportedLanguage | 'system';

/** Labels for language options (not translated — always show native name) */
const LANGUAGE_LABELS: Record<LanguageOption, string> = {
  system: 'System',
  en: 'English',
  fr: 'Français',
};

/** Safe accessor — avoids ESLint security/detect-object-injection on dynamic key */
function getLangLabel(option: LanguageOption): string {
  return LANGUAGE_LABELS[option] ?? option; // eslint-disable-line security/detect-object-injection
}

/**
 * Detect the system/browser language, mapped to a supported language code.
 * Falls back to 'en' if unsupported.
 */
function getSystemLanguage(): SupportedLanguage {
  const nav = navigator.language?.split('-')[0];
  return nav === 'fr' ? 'fr' : 'en';
}

/**
 * Welcome page — renders OUTSIDE AppLayout (no sidebar, no header).
 * Shown on first launch. Guides the user to choose an onboarding path:
 * - Connect Gmail (discover contacts from email)
 * - Add First Contact (manual entry)
 * - Skip (go directly to dashboard, mark onboarding complete)
 */
export const Welcome: React.FC = () => {
  const navigate = useNavigate();
  const { t, setLanguage, currentLanguage } = useTranslation();
  const { completeOnboarding } = useOnboarding();
  const [dropdownOpen, setDropdownOpen] = useState(false);

  // Close dropdown on Escape key
  useEffect(() => {
    if (!dropdownOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [dropdownOpen]);

  // Determine if user has explicitly chosen a language (stored in localStorage)
  // If not, they're on "system" mode
  const hasExplicitChoice =
    typeof window !== 'undefined' &&
    window.localStorage?.getItem('personalflow-language') !== null;

  const [selectedOption, setSelectedOption] = useState<LanguageOption>(
    hasExplicitChoice ? currentLanguage : 'system'
  );

  const handleLanguageChange = useCallback(
    async (option: LanguageOption) => {
      setSelectedOption(option);
      setDropdownOpen(false);

      if (option === 'system') {
        // Remove explicit choice — let i18next use navigator detection
        window.localStorage?.removeItem('personalflow-language');
        const systemLang = getSystemLanguage();
        await setLanguage(systemLang);
        // Re-remove after setLanguage persists it
        window.localStorage?.removeItem('personalflow-language');
      } else {
        await setLanguage(option);
      }
    },
    [setLanguage]
  );

  const handleGmail = useCallback(() => {
    navigate('/onboarding/gmail');
  }, [navigate]);

  const handleManual = useCallback(() => {
    navigate('/onboarding/manual');
  }, [navigate]);

  const handleSkip = useCallback(async () => {
    try {
      await completeOnboarding();
    } catch {
      // Best-effort — navigate even if backend fails
    }
    navigate('/dashboard');
  }, [completeOnboarding, navigate]);

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-6 relative"
      style={{ background: 'var(--gradient-sky)' }}
    >
      {/* Language Selector — top-right corner */}
      <div className="absolute top-4 right-4">
        <div className="relative">
          <button
            onClick={() => setDropdownOpen((prev) => !prev)}
            aria-label={t('onboarding.welcome.languageSelector')}
            aria-expanded={dropdownOpen}
            aria-haspopup="listbox"
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/20 text-sm text-white/80 hover:text-white hover:border-white/40 transition-colors focus:outline-none focus:ring-2 focus:ring-white/50 backdrop-blur-sm"
            style={{ background: 'rgba(255, 255, 255, 0.1)' }}
            data-testid="language-selector"
          >
            <Globe className="w-4 h-4" aria-hidden="true" />
            <span>{getLangLabel(selectedOption)}</span>
            <ChevronDown
              className={`w-3 h-3 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>

          {dropdownOpen && (
            <>
              {/* Backdrop to close dropdown */}
              <div
                className="fixed inset-0 z-10"
                onClick={() => setDropdownOpen(false)}
                aria-hidden="true"
              />
              <ul
                role="listbox"
                aria-label={t('onboarding.welcome.languageSelector')}
                className="absolute right-0 mt-1 z-20 rounded-lg border border-white/20 backdrop-blur-md overflow-hidden min-w-[140px]"
                style={{ background: 'rgba(30, 61, 89, 0.9)' }}
              >
                {(Object.keys(LANGUAGE_LABELS) as LanguageOption[]).map(
                  (option) => (
                    <li
                      key={option}
                      role="option"
                      aria-selected={selectedOption === option}
                      onClick={() => handleLanguageChange(option)}
                      className={`px-4 py-2 text-sm cursor-pointer transition-colors ${
                        selectedOption === option
                          ? 'text-white font-medium'
                          : 'text-white/70 hover:text-white'
                      }`}
                      style={
                        selectedOption === option
                          ? { background: 'rgba(250, 152, 25, 0.2)' }
                          : undefined
                      }
                      onMouseEnter={(e) => {
                        if (selectedOption !== option) {
                          e.currentTarget.style.background =
                            'rgba(255, 255, 255, 0.1)';
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (selectedOption !== option) {
                          e.currentTarget.style.background = '';
                        }
                      }}
                    >
                      {getLangLabel(option)}
                      {option === 'system' && (
                        <span className="text-white/40 ml-1 text-xs">
                          ({getLangLabel(getSystemLanguage())})
                        </span>
                      )}
                    </li>
                  )
                )}
              </ul>
            </>
          )}
        </div>
      </div>

      {/* Branding */}
      <div className="mb-12 text-center">
        <h1 className="text-4xl font-bold tracking-tight mb-3">
          <span className="text-white">Personal</span>
          <span style={{ color: '#FA9819' }}>FLOW</span>
        </h1>
        <p className="text-white/70 text-lg max-w-md">
          {t('onboarding.welcome.subtitle')}
        </p>
      </div>

      {/* Path Cards */}
      <div className="flex flex-col sm:flex-row gap-4 w-full max-w-2xl">
        {/* Gmail Path */}
        <button
          onClick={handleGmail}
          aria-label={t('onboarding.welcome.gmailPath.title')}
          className="flex-1 flex flex-col items-center gap-4 p-8 rounded-xl border border-white/20 backdrop-blur-sm hover:border-white/40 transition-colors text-left focus:outline-none focus:ring-2 focus:ring-white/50 focus:ring-offset-2 focus:ring-offset-transparent"
          style={{ background: 'rgba(255, 255, 255, 0.1)' }}
        >
          <div
            className="w-14 h-14 rounded-full flex items-center justify-center"
            style={{ background: 'rgba(250, 152, 25, 0.2)' }}
          >
            <Mail className="w-7 h-7 text-white" aria-hidden="true" />
          </div>
          <div className="text-center">
            <h2 className="text-lg font-semibold text-white mb-1">
              {t('onboarding.welcome.gmailPath.title')}
            </h2>
            <p className="text-sm text-white/70">
              {t('onboarding.welcome.gmailPath.description')}
            </p>
          </div>
        </button>

        {/* Manual Contact Path */}
        <button
          onClick={handleManual}
          aria-label={t('onboarding.welcome.manualPath.title')}
          className="flex-1 flex flex-col items-center gap-4 p-8 rounded-xl border border-white/20 backdrop-blur-sm hover:border-white/40 transition-colors text-left focus:outline-none focus:ring-2 focus:ring-white/50 focus:ring-offset-2 focus:ring-offset-transparent"
          style={{ background: 'rgba(255, 255, 255, 0.1)' }}
        >
          <div
            className="w-14 h-14 rounded-full flex items-center justify-center"
            style={{ background: 'rgba(250, 152, 25, 0.2)' }}
          >
            <UserPlus className="w-7 h-7 text-white" aria-hidden="true" />
          </div>
          <div className="text-center">
            <h2 className="text-lg font-semibold text-white mb-1">
              {t('onboarding.welcome.manualPath.title')}
            </h2>
            <p className="text-sm text-white/70">
              {t('onboarding.welcome.manualPath.description')}
            </p>
          </div>
        </button>
      </div>

      {/* Skip Link */}
      <div className="mt-8">
        <button
          onClick={handleSkip}
          aria-label={t('onboarding.welcome.skipAriaLabel')}
          className="text-sm text-white/60 underline-offset-4 hover:underline hover:text-white transition-colors focus:outline-none focus:ring-2 focus:ring-white/50 focus:ring-offset-2 focus:ring-offset-transparent rounded"
        >
          {t('onboarding.welcome.skip')}
        </button>
      </div>
    </div>
  );
};

export default Welcome;
