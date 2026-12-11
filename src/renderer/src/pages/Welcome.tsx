// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 1 of 3, "Bring your contacts in" (Stories 93.1, 93.3): renders inside
 * the onboarding frame. Entering it records step 1. The content is the list of
 * supported ways in. The footer offers Skip (→ step 2) while no contact is
 * stored, then a primary "Continue with {count} contacts"; it holds back until
 * the first count read resolves. Step 1 never navigates by itself.
 */
import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../hooks/app/useTranslation';
import { useOnboarding } from '../hooks/app/useOnboarding';
import {
  OnboardingPane,
  ONBOARDING_HEADING_ID,
} from './onboarding/frame/OnboardingPane';
import { OnboardingFooter } from './onboarding/frame/OnboardingFooter';
import { LanguageControl } from './onboarding/frame/LanguageControl';
import { ONBOARDING_STEP_ROUTES } from './onboarding/frame/onboardingSteps';
import { WaysInList } from './onboarding/step1/WaysInList';
import { useStoredContactCount } from './onboarding/step1/useStoredContactCount';

export const Welcome: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { recordStep } = useOnboarding();
  const contactCount = useStoredContactCount();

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
      headingId={ONBOARDING_HEADING_ID}
      privacy={t('onboarding.contacts.privacy')}
      footer={
        <OnboardingFooter
          kind="step1"
          contactCount={contactCount}
          onSkip={toStep2}
          onContinue={toStep2}
        />
      }
    >
      <WaysInList
        labelledBy={ONBOARDING_HEADING_ID}
        storedCount={contactCount}
      />
    </OnboardingPane>
  );
};

export default Welcome;
