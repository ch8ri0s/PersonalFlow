// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, UserPlus, Globe, ChevronDown } from 'lucide-react';
import { LinkedInIcon } from '../components/icons/LinkedInIcon';
import { useTranslation } from '../hooks/app/useTranslation';
import logoColor from '../assets/logo-color.png';
import { useOnboarding } from '../hooks/app/useOnboarding';
import { useUIStore } from '../stores/uiStore';
import type { SupportedLanguage } from '../i18n';

/** Language option including "system" auto-detect */
type LanguageOption = SupportedLanguage | 'system';

/**
 * Native names of the languages — never translated. "system" is not a
 * language: its label comes from the translations.
 */
const LANGUAGE_LABELS: Record<LanguageOption, string> = {
  system: '',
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
 * Welcome page — renders OUTSIDE the AppShell (no sidebar, no header).
 * Shown on first launch. Guides the user to choose an onboarding path:
 * - Connect Gmail (discover contacts from email)
 * - Add First Contact (manual entry)
 * - Skip (go directly to dashboard, mark onboarding complete)
 */
export const Welcome: React.FC = () => {
  const navigate = useNavigate();
  // Exits into shell routes leave a stored Graph mode (Story 86.7).
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const { t, setLanguage, currentLanguage } = useTranslation();
  const { completeOnboarding } = useOnboarding();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const langLabel = (option: LanguageOption): string =>
    option === 'system'
      ? t('onboarding.welcome.systemLanguage')
      : getLangLabel(option);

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

  const handleLinkedIn = useCallback(() => {
    navigate('/onboarding/linkedin');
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
    navigateClassic('/dashboard');
  }, [completeOnboarding, navigateClassic]);

  return (
    <div
      data-testid="welcome-screen"
      className="min-h-screen flex flex-col items-center justify-center p-6 relative"
      style={{ background: 'var(--gradient-hero)' }}
    >
      {/* Language Selector — top-right corner */}
      <div className="absolute top-4 right-4">
        <div className="relative">
          <button
            onClick={() => setDropdownOpen((prev) => !prev)}
            aria-label={t('onboarding.welcome.languageSelector')}
            aria-expanded={dropdownOpen}
            aria-haspopup="listbox"
            className="inline-flex items-center gap-2 px-3 min-h-[44px] rounded-lg border text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 backdrop-blur-sm"
            style={{
              background: 'color-mix(in srgb, var(--card) 50%, transparent)',
              borderColor: 'var(--border)',
              color: 'var(--foreground)',
            }}
            data-testid="language-selector"
          >
            <Globe className="w-4 h-4" aria-hidden="true" />
            <span>{langLabel(selectedOption)}</span>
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
                className="absolute right-0 mt-1 z-20 rounded-lg border backdrop-blur-md overflow-hidden min-w-[140px] shadow-lg"
                style={{
                  background:
                    'color-mix(in srgb, var(--card) 90%, transparent)',
                  borderColor: 'var(--border)',
                }}
              >
                {(Object.keys(LANGUAGE_LABELS) as LanguageOption[]).map(
                  (option) => (
                    <li
                      key={option}
                      role="option"
                      aria-selected={selectedOption === option}
                      tabIndex={0}
                      onClick={() => handleLanguageChange(option)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void handleLanguageChange(option);
                        }
                      }}
                      className={`px-4 py-2 text-sm cursor-pointer transition-colors hover:bg-foreground/5 focus:bg-foreground/5 focus:outline-none ${
                        selectedOption === option ? 'font-medium' : ''
                      }`}
                      style={{
                        color: 'var(--foreground)',
                        ...(selectedOption === option
                          ? { background: 'rgba(250, 152, 25, 0.15)' }
                          : undefined),
                      }}
                    >
                      {langLabel(option)}
                      {option === 'system' && (
                        <span
                          className="ml-1 text-xs"
                          style={{ color: 'var(--muted-foreground)' }}
                        >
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
      <div className="mb-12 text-center flex flex-col items-center">
        <img src={logoColor} alt="PersonalFLOW" className="h-16 mb-4" />
        <p
          className="text-lg max-w-md"
          style={{ color: 'var(--muted-foreground)' }}
        >
          {t('onboarding.welcome.subtitle')}
        </p>
      </div>

      {/* Path Cards */}
      <div className="flex flex-col sm:flex-row flex-wrap justify-center gap-4 w-full max-w-3xl">
        {/* Gmail Path — primary recommended action */}
        <button
          onClick={handleGmail}
          aria-label={t('onboarding.welcome.gmailPath.title')}
          data-testid="welcome-path-gmail"
          className="flex-1 min-w-[200px] flex flex-col items-center gap-4 p-8 rounded-xl border-2 backdrop-blur-sm transition-all text-left focus:outline-none focus:ring-2 focus:ring-offset-2 hover:shadow-lg"
          style={{
            background:
              'color-mix(in srgb, var(--action-primary) 6%, transparent)',
            borderColor: 'var(--action-primary)',
          }}
        >
          <div
            className="w-14 h-14 rounded-full flex items-center justify-center"
            style={{
              background:
                'color-mix(in srgb, var(--action-primary) 15%, transparent)',
            }}
          >
            <Mail
              className="w-7 h-7"
              style={{ color: 'var(--action-primary)' }}
              aria-hidden="true"
            />
          </div>
          <div className="text-center">
            <span
              className="inline-block text-xs font-medium px-2 py-0.5 rounded-full mb-2"
              style={{
                background: 'rgba(250, 152, 25, 0.15)',
                color:
                  'color-mix(in srgb, var(--action-primary) 55%, var(--foreground))',
              }}
            >
              {t('onboarding.welcome.gmailPath.recommended')}
            </span>
            <h2
              className="text-lg font-semibold mb-1"
              style={{ color: 'var(--foreground)' }}
            >
              {t('onboarding.welcome.gmailPath.title')}
            </h2>
            <p className="text-sm" style={{ color: 'var(--muted-foreground)' }}>
              {t('onboarding.welcome.gmailPath.description')}
            </p>
          </div>
        </button>

        {/* LinkedIn Extension Path */}
        <button
          onClick={handleLinkedIn}
          aria-label={t('onboarding.welcome.linkedinPath.title')}
          className="flex-1 min-w-[200px] flex flex-col items-center gap-4 p-8 rounded-xl border backdrop-blur-sm transition-all text-left focus:outline-none focus:ring-2 focus:ring-offset-2 hover:shadow-lg"
          style={{
            background: 'color-mix(in srgb, var(--card) 65%, transparent)',
            borderColor: 'var(--border)',
          }}
          data-testid="welcome-path-linkedin"
        >
          <div
            className="w-14 h-14 rounded-full flex items-center justify-center"
            style={{ background: 'rgba(250, 152, 25, 0.15)' }}
          >
            <LinkedInIcon
              className="w-7 h-7"
              style={{ color: '#FA9819' }}
              aria-hidden="true"
            />
          </div>
          <div className="text-center">
            <h2
              className="text-lg font-semibold mb-1"
              style={{ color: 'var(--foreground)' }}
            >
              {t('onboarding.welcome.linkedinPath.title')}
            </h2>
            <p className="text-sm" style={{ color: 'var(--muted-foreground)' }}>
              {t('onboarding.welcome.linkedinPath.description')}
            </p>
            <p
              className="text-xs mt-1"
              style={{ color: 'var(--muted-foreground)' }}
            >
              {t('onboarding.welcome.linkedinPath.compatibility')}
            </p>
          </div>
        </button>

        {/* Manual Contact Path */}
        <button
          onClick={handleManual}
          aria-label={t('onboarding.welcome.manualPath.title')}
          data-testid="welcome-path-manual"
          className="flex-1 min-w-[200px] flex flex-col items-center gap-4 p-8 rounded-xl border backdrop-blur-sm transition-all text-left focus:outline-none focus:ring-2 focus:ring-offset-2 hover:shadow-lg"
          style={{
            background: 'color-mix(in srgb, var(--card) 65%, transparent)',
            borderColor: 'var(--border)',
          }}
        >
          <div
            className="w-14 h-14 rounded-full flex items-center justify-center"
            style={{ background: 'rgba(250, 152, 25, 0.15)' }}
          >
            <UserPlus
              className="w-7 h-7"
              style={{ color: '#FA9819' }}
              aria-hidden="true"
            />
          </div>
          <div className="text-center">
            <h2
              className="text-lg font-semibold mb-1"
              style={{ color: 'var(--foreground)' }}
            >
              {t('onboarding.welcome.manualPath.title')}
            </h2>
            <p className="text-sm" style={{ color: 'var(--muted-foreground)' }}>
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
          className="min-h-[44px] px-4 text-sm underline-offset-4 hover:underline transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 rounded inline-flex items-center"
          style={{ color: 'var(--muted-foreground)' }}
        >
          {t('onboarding.welcome.skip')}
        </button>
      </div>
    </div>
  );
};

export default Welcome;
