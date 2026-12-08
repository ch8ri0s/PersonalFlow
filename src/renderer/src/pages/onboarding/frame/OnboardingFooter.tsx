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
 * Back never undoes work. Continue appearing takes no focus, and the forward
 * control is one button element whatever it reads (DW-583). Step 1 holds it
 * back while the contact count is pending (`null`).
 */
import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { buttonVariants } from '../../../ui/shadcn/button';
import { setupCn, setupFocusRing, setupText } from '../../../components/setup';

export type GuideResult = 'none' | 'success' | 'failed';

export type OnboardingFooterProps =
  | {
      kind: 'step1';
      /** Stored contacts; `null` while the first read is pending. */
      contactCount: number | null;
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

interface ForwardControl {
  variant: 'link' | 'default' | 'outline';
  label: string;
  onClick: () => void;
  testId: 'onboarding-skip' | 'onboarding-continue';
}

/** The right-hand control of each footer kind; `null` when there is none. */
const useForwardControl = (
  props: OnboardingFooterProps
): ForwardControl | null => {
  const { t } = useTranslation();
  const skip = (onSkip: () => void): ForwardControl => ({
    variant: 'link',
    label: t('onboarding.steps.skip'),
    onClick: onSkip,
    testId: 'onboarding-skip',
  });
  const proceed = (
    label: string,
    onClick: () => void,
    variant: 'default' | 'outline' = 'default'
  ): ForwardControl => ({
    variant,
    label,
    onClick,
    testId: 'onboarding-continue',
  });

  switch (props.kind) {
    case 'step1':
      // Pending: hold the control back so Skip never flashes into Continue.
      if (props.contactCount === null) return null;
      return props.contactCount > 0
        ? proceed(
            t('onboarding.steps.continueWithContacts', {
              count: props.contactCount,
            }),
            props.onContinue
          )
        : skip(props.onSkip);
    case 'step2':
      return props.hasStatus
        ? proceed(t('onboarding.steps.continue'), props.onContinue)
        : skip(props.onSkip);
    case 'guide':
      return proceed(
        props.result === 'failed'
          ? t('onboarding.steps.continueWithoutAi')
          : t('onboarding.steps.continue'),
        props.onContinue,
        props.result === 'success' ? 'default' : 'outline'
      );
    default:
      return null;
  }
};

/**
 * One `<button>` that swaps label, variant and handler (DW-583): a focused
 * Skip that becomes Continue is the same DOM node, so focus stays on it.
 * Skip is styled as the underlined text link (24px hit height).
 */
const FooterForward: React.FC<{ control: ForwardControl }> = ({ control }) => (
  <button
    type="button"
    data-testid={control.testId}
    data-variant={control.variant}
    onClick={control.onClick}
    className={setupCn(
      control.variant === 'link'
        ? [
            'inline-flex min-h-setup-link-min-height items-center rounded-setup-sm text-left',
            setupText.link,
          ]
        : [
            buttonVariants({ variant: control.variant }),
            NAV_BUTTON,
            control.variant === 'default' && ONBOARDING_PRIMARY_BUTTON,
          ],
      setupFocusRing
    )}
  >
    {control.label}
  </button>
);

export const OnboardingFooter: React.FC<OnboardingFooterProps> = (props) => {
  const { t } = useTranslation();
  const onBack = props.kind === 'step1' ? null : props.onBack;
  const forward = useForwardControl(props);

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
      {forward ? <FooterForward control={forward} /> : <span />}
    </div>
  );
};
