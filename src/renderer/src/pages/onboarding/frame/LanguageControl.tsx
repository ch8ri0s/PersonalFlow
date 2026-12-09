// SPDX-License-Identifier: EUPL-1.2
import React, { useId } from 'react';
import { Globe } from 'lucide-react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '../../../i18n';
import { setupCn, setupFocusRing } from '../../../components/setup';

/** `[code, native name]` pairs; native names are never translated. */
const LANGUAGES = Object.entries(SUPPORTED_LANGUAGES) as Array<
  [SupportedLanguage, string]
>;

/**
 * Step 1's labelled language control (top right of the pane). Each option is
 * written in its own language and carries `lang`; `<html lang>` follows the
 * choice live (i18n `bindHtmlLang`).
 */
export const LanguageControl: React.FC = () => {
  const { t, setLanguage, currentLanguage } = useTranslation();
  const id = useId();

  return (
    <div className="flex items-center gap-[6px]">
      <Globe
        aria-hidden="true"
        className="h-[14px] w-[14px] text-setup-nav-fg-muted"
      />
      <label htmlFor={id} className="sr-only">
        {t('onboarding.steps.language')}
      </label>
      <select
        id={id}
        data-testid="language-selector"
        value={currentLanguage}
        onChange={(event) =>
          void setLanguage(event.target.value as SupportedLanguage)
        }
        className={setupCn(
          'min-h-[24px] rounded-setup-sm bg-transparent text-setup-row-detail text-setup-nav-fg',
          setupFocusRing
        )}
      >
        {LANGUAGES.map(([language, nativeName]) => (
          <option key={language} value={language} lang={language}>
            {nativeName}
          </option>
        ))}
      </select>
    </div>
  );
};
