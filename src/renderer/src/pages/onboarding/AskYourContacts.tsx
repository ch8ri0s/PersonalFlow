// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 2 of 3, "Ask your contacts" (Story 93.1 frame). The assistant and
 * local AI rows are Story 93.7's; until then the content is a placeholder
 * whose links open the two guide mount points. Entering the step records it.
 */
import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../../hooks/app/useTranslation';
import { useOnboarding } from '../../hooks/app/useOnboarding';
import { SetupTextLink } from '../../components/setup';
import { OnboardingPane } from './frame/OnboardingPane';
import { OnboardingFooter } from './frame/OnboardingFooter';
import {
  ONBOARDING_GUIDE_ROUTES,
  ONBOARDING_STEP_ROUTES,
  type OnboardingGuideLocationState,
} from './frame/onboardingSteps';

const OPENED_FROM_STEP_2: OnboardingGuideLocationState = { openerStep: 2 };

export const AskYourContacts: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { recordStep } = useOnboarding();

  useEffect(() => {
    void recordStep(2);
  }, [recordStep]);

  const toStep3 = () => navigate(ONBOARDING_STEP_ROUTES[3]);

  return (
    <OnboardingPane
      step={2}
      title={t('onboarding.ai.title')}
      lede={t('onboarding.ai.lede')}
      footer={
        <OnboardingFooter
          kind="step2"
          hasStatus={false}
          onBack={() => navigate(ONBOARDING_STEP_ROUTES[1])}
          onSkip={toStep3}
          onContinue={toStep3}
        />
      }
    >
      {/* Placeholder until Story 93.7 (step-2 rows). */}
      <div
        data-testid="onboarding-ai-placeholder"
        data-story="93.7"
        className="flex flex-col items-start gap-[8px]"
      >
        <SetupTextLink
          onClick={() =>
            navigate(ONBOARDING_GUIDE_ROUTES.assistant, {
              state: OPENED_FROM_STEP_2,
            })
          }
        >
          {t('onboarding.assistant.title')}
        </SetupTextLink>
        <SetupTextLink
          onClick={() =>
            navigate(ONBOARDING_GUIDE_ROUTES.localAi, {
              state: OPENED_FROM_STEP_2,
            })
          }
        >
          {t('onboarding.localAi.title')}
        </SetupTextLink>
      </div>
    </OnboardingPane>
  );
};

export default AskYourContacts;
