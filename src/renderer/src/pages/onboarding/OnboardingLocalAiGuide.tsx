// SPDX-License-Identifier: EUPL-1.2
/**
 * The local AI guide inside the onboarding frame (Stories 91.9, 93.7), at
 * `/onboarding/local-ai`. It adds no step: the pane shows the opener step
 * (router state, default 2) with the guide title as its h1, then the guide
 * body (its 3 s recheck stays inside it) and the guide footer: Back to the
 * opener, Continue to step 3, primary once local AI is `ready`.
 *
 * Opening it marks local AI visited in step 2's session, so the step-2 row
 * shows the live status as its result. It records no step: a relaunch
 * resumes at the opener.
 */
import React, { useEffect, useMemo } from 'react';
import type { RefObject } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../hooks/app/useTranslation';
import { useLocalAIStatus } from '../../hooks/ai/useLocalAIStatus';
import { LocalAIGuideBody } from '../../components/ai/localAIGuide';
import { OnboardingPane, ONBOARDING_HEADING_ID } from './frame/OnboardingPane';
import { OnboardingFooter } from './frame/OnboardingFooter';
import { useOnboardingFrame } from './frame/onboardingFrameContext';
import {
  ONBOARDING_STEP_ROUTES,
  guideOpenerStep,
  routeForStep,
} from './frame/onboardingSteps';
import { markLocalAiVisited } from './step2/aiChoiceSession';

/** The frame's h1, resolved when needed (the pane owns the element). */
function useHeadingRef(): RefObject<HTMLElement | null> {
  return useMemo(
    () => ({
      get current() {
        return document.getElementById(ONBOARDING_HEADING_ID);
      },
    }),
    []
  );
}

export const OnboardingLocalAiGuide: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { announce } = useOnboardingFrame();
  const { status } = useLocalAIStatus();
  const headingRef = useHeadingRef();
  const openerStep = guideOpenerStep(location.state);

  useEffect(() => {
    markLocalAiVisited();
  }, []);

  return (
    <OnboardingPane
      step={openerStep}
      title={t('onboarding.localAi.title')}
      lede={t('onboarding.localAi.lede')}
      testId="onboarding-guide-localAi"
      footer={
        <OnboardingFooter
          kind="guide"
          result={status?.state === 'ready' ? 'success' : 'none'}
          onBack={() => navigate(routeForStep(openerStep))}
          onContinue={() => navigate(ONBOARDING_STEP_ROUTES[3])}
        />
      }
    >
      <LocalAIGuideBody
        announce={announce}
        labelledBy={ONBOARDING_HEADING_ID}
        fallbackFocusRef={headingRef}
      />
    </OnboardingPane>
  );
};

export default OnboardingLocalAiGuide;
