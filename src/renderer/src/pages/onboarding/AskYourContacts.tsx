// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 2 of 3, "Ask your contacts" (Stories 93.1, 93.7): two equal rows, an
 * assistant the user already has, then local AI through Ollama. Each row
 * opens its guide inside the frame (opener step 2) and shows what the guide
 * reached this session. The footer reads Skip until a row shows a result
 * status, then Continue (the same button, DW-583); an unavailable row is not
 * an outcome. Entering the step records it.
 */
import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../../hooks/app/useTranslation';
import { useOnboarding } from '../../hooks/app/useOnboarding';
import { OnboardingPane, ONBOARDING_HEADING_ID } from './frame/OnboardingPane';
import { OnboardingFooter } from './frame/OnboardingFooter';
import {
  ONBOARDING_GUIDE_ROUTES,
  ONBOARDING_STEP_ROUTES,
  type OnboardingGuide,
  type OnboardingGuideLocationState,
} from './frame/onboardingSteps';
import { AiChoiceList } from './step2/AiChoiceList';
import { useAiChoices } from './step2/useAiChoices';

const OPENED_FROM_STEP_2: OnboardingGuideLocationState = { openerStep: 2 };

export const AskYourContacts: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { recordStep } = useOnboarding();
  const choices = useAiChoices();

  useEffect(() => {
    void recordStep(2);
  }, [recordStep]);

  const toStep3 = () => navigate(ONBOARDING_STEP_ROUTES[3]);
  const openGuide = (guide: OnboardingGuide) =>
    navigate(
      guide === 'assistant'
        ? ONBOARDING_GUIDE_ROUTES.assistant
        : ONBOARDING_GUIDE_ROUTES.localAi,
      { state: OPENED_FROM_STEP_2 }
    );

  return (
    <OnboardingPane
      step={2}
      title={t('onboarding.ai.title')}
      lede={t('onboarding.ai.lede')}
      footer={
        <OnboardingFooter
          kind="step2"
          hasStatus={choices.rows.hasStatus}
          onBack={() => navigate(ONBOARDING_STEP_ROUTES[1])}
          onSkip={toStep3}
          onContinue={toStep3}
        />
      }
    >
      <AiChoiceList
        labelledBy={ONBOARDING_HEADING_ID}
        choices={choices}
        onOpenGuide={openGuide}
      />
    </OnboardingPane>
  );
};

export default AskYourContacts;
