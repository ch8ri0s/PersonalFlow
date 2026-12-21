// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { setupCn } from '../../../components/setup';
import {
  ONBOARDING_STEP_TOTAL,
  type OnboardingStepNumber,
} from './onboardingSteps';

const SEGMENTS: readonly OnboardingStepNumber[] = [1, 2, 3];

/**
 * "Step n of 3" over three 4px segments (UX-DR13). Not navigation: the
 * segments are decorative, the words carry the step.
 */
export const StepIndicator: React.FC<{ step: OnboardingStepNumber }> = ({
  step,
}) => {
  const { t } = useTranslation();
  return (
    <div data-testid="step-indicator" className="flex flex-col gap-[8px]">
      <p className="text-setup-step-count uppercase text-setup-nav-fg-muted">
        {t('onboarding.steps.indicator', {
          current: step,
          total: ONBOARDING_STEP_TOTAL,
        })}
      </p>
      <div aria-hidden="true" className="flex gap-[4px]">
        {SEGMENTS.map((segment) => (
          <span
            key={segment}
            data-active={segment <= step ? 'true' : 'false'}
            className={setupCn(
              'h-[4px] flex-1 rounded-setup-full',
              segment <= step
                ? 'bg-setup-accent-orange'
                : 'bg-setup-status-track'
            )}
          />
        ))}
      </div>
    </div>
  );
};
