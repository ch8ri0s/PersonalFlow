// SPDX-License-Identifier: EUPL-1.2
/**
 * Guide mount points (Story 93.1): `/onboarding/local-ai` and
 * `/onboarding/assistant` render inside the frame and add no step — they show
 * the step they return to (the opener, from router state, default 2). A guide
 * records nothing, so a relaunch resumes at the opener step.
 *
 * Guide content is Story 91.9 (local AI) and Story 92.4 (assistant); until
 * then the content is a placeholder and the guide result stays 'none'.
 */
import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../hooks/app/useTranslation';
import { OnboardingPane } from './frame/OnboardingPane';
import { OnboardingFooter } from './frame/OnboardingFooter';
import {
  ONBOARDING_STEP_ROUTES,
  guideOpenerStep,
  routeForStep,
  type OnboardingGuide,
} from './frame/onboardingSteps';

const GUIDE_STORY: Record<OnboardingGuide, string> = {
  localAi: '91.9',
  assistant: '92.4',
};

export const OnboardingGuidePlaceholder: React.FC<{
  guide: OnboardingGuide;
}> = ({ guide }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const openerStep = guideOpenerStep(location.state);

  return (
    <OnboardingPane
      step={openerStep}
      title={t(`onboarding.${guide}.title`)}
      lede={t(`onboarding.${guide}.lede`)}
      footer={
        <OnboardingFooter
          kind="guide"
          result="none"
          onBack={() => navigate(routeForStep(openerStep))}
          onContinue={() => navigate(ONBOARDING_STEP_ROUTES[3])}
        />
      }
    >
      {/* Placeholder until the guide's story lands. */}
      <div
        data-testid={`onboarding-guide-placeholder-${guide}`}
        data-story={
          guide === 'localAi' ? GUIDE_STORY.localAi : GUIDE_STORY.assistant
        }
      />
    </OnboardingPane>
  );
};

export default OnboardingGuidePlaceholder;
