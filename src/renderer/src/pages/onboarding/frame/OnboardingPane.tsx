// SPDX-License-Identifier: EUPL-1.2
/**
 * The `onboarding-pane` (UX-DR13), in order: brand row, step indicator, one
 * `h1`, a one-sentence lede, content, privacy line (steps 1 and 3), a 1px
 * divider and the navigation row.
 *
 * On every step or guide change focus moves to the `h1` (`tabindex="-1"`),
 * whose text starts with an `sr-only` "Step n of 3:", and the document title
 * becomes "Step n of 3: {title} — PersonalFLOW". No transition.
 *
 * Below 800px the graph pane is not drawn: its labelled region, holding the
 * pane's text (frame context `graphText`), closes the column after the
 * navigation row instead (Story 93.2).
 */
import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { isMac } from '../../../utils/platform';
import { setupCn } from '../../../components/setup';
import { BrandMark } from './BrandMark';
import { StepIndicator } from './StepIndicator';
import { PrivacyLine } from './PrivacyLine';
import { useOnboardingFrame } from './onboardingFrameContext';
import {
  ONBOARDING_STEP_TOTAL,
  type OnboardingStepNumber,
} from './onboardingSteps';

/** Default `id` of the step `h1`, so a step's list can be labelled by it. */
export const ONBOARDING_HEADING_ID = 'onboarding-step-title';

export interface OnboardingPaneProps {
  /** The step shown: a guide shows the step it returns to. */
  step: OnboardingStepNumber;
  title: string;
  lede: string;
  children?: React.ReactNode;
  /** The privacy sentence; steps 1 and 3 only. */
  privacy?: React.ReactNode;
  /** The navigation row (`OnboardingFooter`). */
  footer: React.ReactNode;
  /** Top-right control of the brand row (step 1's language control). */
  headerAction?: React.ReactNode;
  /** `id` of the `h1` (a step's `ChoiceList` is labelled by it). */
  headingId?: string;
  testId?: string;
}

export const OnboardingPane: React.FC<OnboardingPaneProps> = ({
  step,
  title,
  lede,
  children,
  privacy,
  footer,
  headerAction,
  headingId = ONBOARDING_HEADING_ID,
  testId,
}) => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { graphText } = useOnboardingFrame();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stepLabel = { current: step, total: ONBOARDING_STEP_TOTAL };

  // Keyed on the route only: a language change re-renders the title but
  // must not pull focus off the language control.
  useEffect(() => {
    headingRef.current?.focus();
  }, [pathname]);

  useEffect(() => {
    document.title = t('onboarding.steps.documentTitle', {
      ...stepLabel,
      title,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, step, title]);

  // Leaving onboarding (step 3's exits) restores the app's own title.
  useEffect(
    () => () => {
      document.title = 'PersonalFLOW';
    },
    []
  );

  return (
    <main
      data-testid={testId ?? 'onboarding-pane'}
      data-onboarding-pane=""
      className={setupCn(
        'flex h-full w-[min(480px,100vw)] shrink-0 flex-col gap-[24px] overflow-y-auto bg-setup-content-bg px-[44px] pb-[32px] max-[480px]:px-[16px]',
        isMac() ? 'pt-[44px]' : 'pt-[32px]'
      )}
    >
      <div className="flex items-center justify-between gap-[12px]">
        <BrandMark />
        {headerAction}
      </div>
      <StepIndicator step={step} />
      <div className="flex flex-col gap-[8px]">
        <h1
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className="text-setup-step-title text-setup-nav-fg outline-none"
        >
          <span className="sr-only">
            {t('onboarding.steps.srPrefix', stepLabel)}
          </span>
          {title}
        </h1>
        <p className="text-setup-step-lede text-setup-nav-fg-muted">{lede}</p>
      </div>
      <div className="flex-1">{children}</div>
      {privacy ? <PrivacyLine>{privacy}</PrivacyLine> : null}
      <hr className="border-0 border-t border-setup-status-track" />
      {footer}
      {graphText ? (
        <div
          role="region"
          aria-label={t('onboarding.graph.region')}
          data-testid="onboarding-graph-text-column"
          className="min-[800px]:hidden"
        >
          {graphText}
        </div>
      ) : null}
    </main>
  );
};
