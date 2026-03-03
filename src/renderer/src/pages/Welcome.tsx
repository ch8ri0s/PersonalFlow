// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, UserPlus } from 'lucide-react';
import { useTranslation } from '../hooks/app/useTranslation';
import { useOnboarding } from '../hooks/app/useOnboarding';

/**
 * Welcome page — renders OUTSIDE AppLayout (no sidebar, no header).
 * Shown on first launch. Guides the user to choose an onboarding path:
 * - Connect Gmail (discover contacts from email)
 * - Add First Contact (manual entry)
 * - Skip (go directly to dashboard, mark onboarding complete)
 */
export const Welcome: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { completeOnboarding } = useOnboarding();

  const handleGmail = useCallback(() => {
    navigate('/onboarding/gmail');
  }, [navigate]);

  const handleManual = useCallback(() => {
    navigate('/onboarding/manual');
  }, [navigate]);

  const handleSkip = useCallback(async () => {
    await completeOnboarding();
    navigate('/dashboard');
  }, [completeOnboarding, navigate]);

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
      {/* Branding */}
      <div className="mb-12 text-center">
        <h1 className="text-4xl font-bold tracking-tight text-foreground mb-3">
          {t('onboarding.welcome.title')}
        </h1>
        <p className="text-muted-foreground text-lg max-w-md">
          {t('onboarding.welcome.subtitle')}
        </p>
      </div>

      {/* Path Cards */}
      <div className="flex flex-col sm:flex-row gap-4 w-full max-w-2xl">
        {/* Gmail Path */}
        <button
          onClick={handleGmail}
          aria-label={t('onboarding.welcome.gmailPath.title')}
          className="flex-1 flex flex-col items-center gap-4 p-8 rounded-xl border border-border bg-card hover:bg-accent hover:border-primary transition-colors text-left focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        >
          <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
            <Mail className="w-7 h-7 text-primary" aria-hidden="true" />
          </div>
          <div className="text-center">
            <h2 className="text-lg font-semibold text-foreground mb-1">
              {t('onboarding.welcome.gmailPath.title')}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t('onboarding.welcome.gmailPath.description')}
            </p>
          </div>
        </button>

        {/* Manual Contact Path */}
        <button
          onClick={handleManual}
          aria-label={t('onboarding.welcome.manualPath.title')}
          className="flex-1 flex flex-col items-center gap-4 p-8 rounded-xl border border-border bg-card hover:bg-accent hover:border-primary transition-colors text-left focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        >
          <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
            <UserPlus className="w-7 h-7 text-primary" aria-hidden="true" />
          </div>
          <div className="text-center">
            <h2 className="text-lg font-semibold text-foreground mb-1">
              {t('onboarding.welcome.manualPath.title')}
            </h2>
            <p className="text-sm text-muted-foreground">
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
          className="text-sm text-muted-foreground underline-offset-4 hover:underline hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded"
        >
          {t('onboarding.welcome.skip')}
        </button>
      </div>
    </div>
  );
};

export default Welcome;
