// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 3 of 3, "Setup complete" (Stories 93.1, 93.9): three summary tiles
 * (contacts, assistant, local AI) derived live from steps 1 and 2, a privacy
 * line that names the assistant while its tile reads Connected, or else any
 * enabled assistant (otherwise contacts stay on this computer), and the two
 * exits. Entering the step records it; the footer is Back only.
 *
 * Exits (DW-1205): "Open the graph" (primary, → /network) and "Open contacts"
 * (outline, → /contacts) navigate first and set `onboarding_completed` once
 * step 3 unmounts, i.e. once the router committed the exit route, so the
 * frame's "completed → /dashboard" redirect can never win the race. If the
 * step never unmounts, a fallback timer writes it. One write per exit; Back
 * and the tile buttons unmount the step too but never complete.
 */
import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../../hooks/app/useTranslation';
import { useOnboarding } from '../../hooks/app/useOnboarding';
import { useUIStore } from '../../stores/uiStore';
import { buttonVariants } from '../../ui/shadcn/button';
import { setupCn, setupFocusRing } from '../../components/setup';
import { OnboardingPane, ONBOARDING_HEADING_ID } from './frame/OnboardingPane';
import {
  OnboardingFooter,
  ONBOARDING_PRIMARY_BUTTON,
} from './frame/OnboardingFooter';
import {
  ONBOARDING_GUIDE_ROUTES,
  ONBOARDING_STEP_ROUTES,
  type OnboardingGuide,
  type OnboardingGuideLocationState,
} from './frame/onboardingSteps';
import { SummaryTileList } from './step3/SummaryTileList';
import { useSummaryTiles } from './step3/useSummaryTiles';

const EXIT_BUTTON =
  'h-auto min-h-[36px] whitespace-normal rounded-setup-md px-[16px] py-[6px]';

const OPENED_FROM_STEP_3: OnboardingGuideLocationState = { openerStep: 3 };

/** How long an exit waits for step 3 to unmount before completing anyway. */
export const EXIT_COMPLETE_FALLBACK_MS = 3000;

type ExitRoute = '/network' | '/contacts';

/**
 * Navigate first, complete after the route committed (step 3 unmounts), or
 * after the fallback timer if it never does. One write per exit.
 */
function useCompleteAfterExit(): (route: ExitRoute) => void {
  // Exits into shell routes leave a stored Graph mode (Story 86.7).
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const { completeOnboarding } = useOnboarding();
  const completeRef = useRef(completeOnboarding);
  completeRef.current = completeOnboarding;
  const exitPressedRef = useRef(false);
  const writtenRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const completeOnce = () => {
    if (!exitPressedRef.current || writtenRef.current) return;
    writtenRef.current = true;
    void completeRef.current();
  };
  const completeOnceRef = useRef(completeOnce);
  completeOnceRef.current = completeOnce;

  // Unmount = the exit route committed: write now, drop the fallback.
  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      timerRef.current = null;
      completeOnceRef.current();
    },
    []
  );

  return (route) => {
    if (exitPressedRef.current) return;
    exitPressedRef.current = true;
    navigateClassic(route);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      completeOnceRef.current();
    }, EXIT_COMPLETE_FALLBACK_MS);
  };
}

export const OnboardingComplete: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { recordStep } = useOnboarding();
  const tiles = useSummaryTiles();
  const exitTo = useCompleteAfterExit();

  useEffect(() => {
    void recordStep(3);
  }, [recordStep]);

  const openGuide = (guide: OnboardingGuide) =>
    navigate(
      guide === 'assistant'
        ? ONBOARDING_GUIDE_ROUTES.assistant
        : ONBOARDING_GUIDE_ROUTES.localAi,
      { state: OPENED_FROM_STEP_3 }
    );

  return (
    <OnboardingPane
      step={3}
      title={t('onboarding.summary.title')}
      lede={t('onboarding.summary.lede')}
      privacy={t(tiles.privacy.key, tiles.privacy.values)}
      footer={
        <OnboardingFooter
          kind="step3"
          onBack={() => navigate(ONBOARDING_STEP_ROUTES[2])}
        />
      }
    >
      <div className="flex flex-col gap-[24px]">
        <SummaryTileList
          labelledBy={ONBOARDING_HEADING_ID}
          tiles={tiles}
          onOpenGuide={openGuide}
        />
        <div className="flex flex-wrap gap-[8px]">
          <button
            type="button"
            data-testid="onboarding-open-graph"
            onClick={() => exitTo('/network')}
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
            onClick={() => exitTo('/contacts')}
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
