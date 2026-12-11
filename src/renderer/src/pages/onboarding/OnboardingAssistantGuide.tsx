// SPDX-License-Identifier: EUPL-1.2
/**
 * The assistant guide inside the onboarding frame (Stories 92.4–92.7, 93.7),
 * at `/onboarding/assistant`. It adds no step: the pane shows the opener step
 * (router state, default 2) with the guide title as its h1, then the same
 * connect flow as Settings (`AssistantConnectGuide`, embedded under the h1)
 * and the guide footer: Back to the opener, Continue to step 3 — primary
 * once the assistant is connected, "Continue without AI" after a failed
 * registration.
 *
 * Each outcome (connect result, copyable setup shown) goes to step 2's
 * session. "Set up local AI" opens `/onboarding/local-ai` with the same
 * opener. It records no step: a relaunch resumes at the opener.
 */
import React, { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../hooks/app/useTranslation';
import { AssistantConnectGuide } from '../../components/assistant/AssistantConnectGuide';
import { useHostGrantState } from '../../components/assistant/useHostGrantState';
import type { AssistantGuideOutcome } from '../../components/assistant/assistantGuideOutcome';
import { OnboardingPane, ONBOARDING_HEADING_ID } from './frame/OnboardingPane';
import { useOnboardingFrame } from './frame/onboardingFrameContext';
import { OnboardingFooter, type GuideResult } from './frame/OnboardingFooter';
import {
  ONBOARDING_GUIDE_ROUTES,
  ONBOARDING_STEP_ROUTES,
  guideOpenerStep,
  routeForStep,
  type OnboardingGuideLocationState,
} from './frame/onboardingSteps';
import {
  setAssistantOutcome,
  useAiChoiceSession,
} from './step2/aiChoiceSession';

/** The footer result for the latest outcome (a hand setup counts once enabled). */
export function assistantGuideResult(
  outcome: AssistantGuideOutcome | null,
  grant: string | null
): GuideResult {
  if (!outcome) return 'none';
  if (outcome.kind === 'connected') return 'success';
  if (outcome.kind === 'failed') return 'failed';
  return grant === 'enabled' ? 'success' : 'none';
}

const noop = () => undefined;

export const OnboardingAssistantGuide: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { announce } = useOnboardingFrame();
  const openerStep = guideOpenerStep(location.state);
  const outcome = useAiChoiceSession().assistant;
  const { state: grant } = useHostGrantState(
    outcome?.kind === 'handSetup' ? outcome.hostId : null
  );

  const toOpener = useCallback(
    () => navigate(routeForStep(openerStep)),
    [navigate, openerStep]
  );
  const toLocalAi = useCallback(() => {
    const state: OnboardingGuideLocationState = { openerStep };
    navigate(ONBOARDING_GUIDE_ROUTES.localAi, { state });
  }, [navigate, openerStep]);

  return (
    <OnboardingPane
      step={openerStep}
      title={t('onboarding.assistant.title')}
      lede={t('onboarding.assistant.lede')}
      testId="onboarding-guide-assistant"
      footer={
        <OnboardingFooter
          kind="guide"
          result={assistantGuideResult(outcome, grant)}
          onBack={toOpener}
          onContinue={() => navigate(ONBOARDING_STEP_ROUTES[3])}
        />
      }
    >
      <AssistantConnectGuide
        embedded
        titleId={ONBOARDING_HEADING_ID}
        onBack={toOpener}
        onSettled={noop}
        onSetUpLocalAi={toLocalAi}
        onOutcome={setAssistantOutcome}
        announce={announce}
      />
    </OnboardingPane>
  );
};

export default OnboardingAssistantGuide;
