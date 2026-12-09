// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 3 of 3, "Setup complete" (Story 93.1 frame). The summary tiles are
 * Story 93.9's; until then the content is a placeholder. Entering the step
 * records it. "Open the graph" (primary, → /network) and "Open contacts"
 * (outline, → /contacts) set `onboarding_completed`; the footer is Back only.
 */
import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../../hooks/app/useTranslation';
import { useOnboarding } from '../../hooks/app/useOnboarding';
import { useUIStore } from '../../stores/uiStore';
import { buttonVariants } from '../../ui/shadcn/button';
import { setupCn, setupFocusRing } from '../../components/setup';
import { OnboardingPane } from './frame/OnboardingPane';
import {
  OnboardingFooter,
  ONBOARDING_PRIMARY_BUTTON,
} from './frame/OnboardingFooter';
import { ONBOARDING_STEP_ROUTES } from './frame/onboardingSteps';

const EXIT_BUTTON =
  'h-auto min-h-[36px] whitespace-normal rounded-setup-md px-[16px] py-[6px]';

export const OnboardingComplete: React.FC = () => {
  const navigate = useNavigate();
  // Exits into shell routes leave a stored Graph mode (Story 86.7).
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const { t } = useTranslation();
  const { recordStep, completeOnboarding } = useOnboarding();

  useEffect(() => {
    void recordStep(3);
  }, [recordStep]);

  // Start the write, then leave: the route changes before the completed flag
  // flips, so the frame's "completed → /dashboard" redirect never shows.
  const exitTo = async (route: '/network' | '/contacts') => {
    const completing = completeOnboarding();
    navigateClassic(route);
    await completing;
  };

  return (
    <OnboardingPane
      step={3}
      title={t('onboarding.summary.title')}
      lede={t('onboarding.summary.lede')}
      privacy={t('onboarding.summary.privacy')}
      footer={
        <OnboardingFooter
          kind="step3"
          onBack={() => navigate(ONBOARDING_STEP_ROUTES[2])}
        />
      }
    >
      <div className="flex flex-col gap-[16px]">
        {/* Placeholder until Story 93.9 (summary tiles). */}
        <div data-testid="onboarding-summary-placeholder" data-story="93.9" />
        <div className="flex flex-wrap gap-[8px]">
          <button
            type="button"
            data-testid="onboarding-open-graph"
            onClick={() => void exitTo('/network')}
            className={setupCn(
              buttonVariants({ variant: 'default' }),
              EXIT_BUTTON,
              ONBOARDING_PRIMARY_BUTTON,
              setupFocusRing
            )}
          >
            {t('onboarding.summary.openGraph')}
          </button>
          <button
            type="button"
            data-testid="onboarding-open-contacts"
            onClick={() => void exitTo('/contacts')}
            className={setupCn(
              buttonVariants({ variant: 'outline' }),
              EXIT_BUTTON,
              setupFocusRing
            )}
          >
            {t('onboarding.summary.openContacts')}
          </button>
        </div>
      </div>
    </OnboardingPane>
  );
};

export default OnboardingComplete;
