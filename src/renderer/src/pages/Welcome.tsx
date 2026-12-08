// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 1 of 3, "Welcome" (Story 93.1): renders inside the onboarding frame.
 * Entering it records step 1. The footer offers Skip (→ step 2) until a
 * contact is stored; the contact count is Story 93.3's, so it is 0 here.
 */
import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../hooks/app/useTranslation';
import { useOnboarding } from '../hooks/app/useOnboarding';
import { OnboardingPane } from './onboarding/frame/OnboardingPane';
import { OnboardingFooter } from './onboarding/frame/OnboardingFooter';
import { LanguageControl } from './onboarding/frame/LanguageControl';
import { ONBOARDING_STEP_ROUTES } from './onboarding/frame/onboardingSteps';
import { WelcomePathButtons } from './onboarding/WelcomePathButtons';

export const Welcome: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { recordStep } = useOnboarding();

  useEffect(() => {
    void recordStep(1);
  }, [recordStep]);

  const toStep2 = () => navigate(ONBOARDING_STEP_ROUTES[2]);

  return (
    <OnboardingPane
      testId="welcome-screen"
      step={1}
      title={t('onboarding.steps.welcome.title')}
      lede={t('onboarding.steps.welcome.lede')}
      headerAction={<LanguageControl />}
      privacy={t('onboarding.steps.welcome.privacy')}
      footer={
        <OnboardingFooter
          kind="step1"
          contactCount={0}
          onSkip={toStep2}
          onContinue={toStep2}
        />
      }
    >
      <WelcomePathButtons />
    </OnboardingPane>
  );
};

export default Welcome;
