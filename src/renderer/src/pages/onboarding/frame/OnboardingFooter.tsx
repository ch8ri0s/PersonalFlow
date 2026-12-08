// SPDX-License-Identifier: EUPL-1.2
/**
 * The onboarding navigation row (UX-DR58 footer matrix). A pure component:
 * later stories only feed it state (contact count 93.3, row status 93.7,
 * guide result 91.9/92.4).
 *
 * - step 1: no Back; Skip until a contact exists, then primary
 *   "Continue with {count} contacts".
 * - step 2: Back + Skip, then Continue once a row has a status.
 * - guide: Back to the opener, no Skip, Continue always enabled: outline
 *   until a result, primary after, outline "Continue without AI" after a
 *   failure.
 * - step 3: Back only.
 *
 * Back never undoes work. Continue appearing takes no focus.
 */
import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { buttonVariants } from '../../../ui/shadcn/button';
import {
  SetupTextLink,
  setupCn,
  setupFocusRing,
} from '../../../components/setup';

export type GuideResult = 'none' | 'success' | 'failed';

export type OnboardingFooterProps =
  | {
      kind: 'step1';
      contactCount: number;
      onSkip: () => void;
      onContinue: () => void;
    }
  | {
      kind: 'step2';
      hasStatus: boolean;
      onBack: () => void;
      onSkip: () => void;
      onContinue: () => void;
    }
  | {
      kind: 'guide';
      result: GuideResult;
      onBack: () => void;
      onContinue: () => void;
    }
  | { kind: 'step3'; onBack: () => void };

const NAV_BUTTON =
  'h-auto min-h-[36px] whitespace-normal rounded-setup-md px-[16px] py-[6px]';

/** The one primary (orange) button of a screen (DESIGN › onboarding-pane). */
export const ONBOARDING_PRIMARY_BUTTON =
  'bg-setup-accent-orange text-setup-accent-orange-fg hover:bg-setup-accent-orange/90';

const FooterButton: React.FC<{
  variant: 'default' | 'outline' | 'ghost';
  onClick: () => void;
  children: React.ReactNode;
  testId: string;
}> = ({ variant, onClick, children, testId }) => (
  <button
    type="button"
    data-testid={testId}
    data-variant={variant}
    onClick={onClick}
    className={setupCn(
      buttonVariants({ variant }),
      NAV_BUTTON,
      variant === 'default' && ONBOARDING_PRIMARY_BUTTON,
      setupFocusRing
    )}
  >
    {children}
  </button>
);

/** The right-hand control of each footer kind. */
const FooterForward: React.FC<OnboardingFooterProps> = (props) => {
  const { t } = useTranslation();
  const skip = (onSkip: () => void) => (
    <span data-testid="onboarding-skip" className="inline-flex">
      <SetupTextLink onClick={onSkip}>
        {t('onboarding.steps.skip')}
      </SetupTextLink>
    </span>
  );

  switch (props.kind) {
    case 'step1':
      return props.contactCount > 0 ? (
        <FooterButton
          variant="default"
          onClick={props.onContinue}
          testId="onboarding-continue"
        >
          {t('onboarding.steps.continueWithContacts', {
            count: props.contactCount,
          })}
        </FooterButton>
      ) : (
        skip(props.onSkip)
      );
    case 'step2':
      return props.hasStatus ? (
        <FooterButton
          variant="default"
          onClick={props.onContinue}
          testId="onboarding-continue"
        >
          {t('onboarding.steps.continue')}
        </FooterButton>
      ) : (
        skip(props.onSkip)
      );
    case 'guide':
      return (
        <FooterButton
          variant={props.result === 'success' ? 'default' : 'outline'}
          onClick={props.onContinue}
          testId="onboarding-continue"
        >
          {props.result === 'failed'
            ? t('onboarding.steps.continueWithoutAi')
            : t('onboarding.steps.continue')}
        </FooterButton>
      );
    default:
      return null;
  }
};

export const OnboardingFooter: React.FC<OnboardingFooterProps> = (props) => {
  const { t } = useTranslation();
  const onBack = props.kind === 'step1' ? null : props.onBack;

  return (
    <div
      data-testid="onboarding-footer"
      data-kind={props.kind}
      className="flex min-h-[36px] items-center justify-between gap-[12px]"
    >
      {onBack ? (
        <FooterButton variant="ghost" onClick={onBack} testId="onboarding-back">
          <ChevronLeft aria-hidden="true" className="size-[16px]" />
          {t('onboarding.steps.back')}
        </FooterButton>
      ) : (
        <span />
      )}
      <FooterForward {...props} />
    </div>
  );
};
