// SPDX-License-Identifier: EUPL-1.2
/**
 * Parts of step 1's `contact-form` (Story 93.6, DESIGN › contact-form): one
 * labelled field with its error line, the save-failure alert, and the
 * button classes shared by the form's actions.
 */
import React from 'react';
import { AlertCircle, ChevronLeft } from 'lucide-react';
import { buttonVariants } from '../../../ui/shadcn/button';
import { Input } from '../../../ui/shadcn/input';
import { setupCn, setupFocusRing } from '../../../components/setup';
import { ONBOARDING_PRIMARY_BUTTON } from '../frame/OnboardingFooter';

const ACTION_BUTTON =
  'h-auto min-h-[36px] whitespace-normal rounded-setup-md px-[16px] py-[6px]';

export type ContactFormButtonVariant = 'primary' | 'outline' | 'ghost';

/** A form action in the pane's button style (at most one primary per screen). */
export function contactFormButtonClass(
  variant: ContactFormButtonVariant
): string {
  return setupCn(
    buttonVariants({ variant: variant === 'primary' ? 'default' : variant }),
    ACTION_BUTTON,
    variant === 'primary' && ONBOARDING_PRIMARY_BUTTON,
    variant !== 'primary' && 'text-setup-nav-fg',
    setupFocusRing
  );
}

/** "Back to choices": a ghost button with a left chevron. */
export const BackToChoicesButton: React.FC<{
  label: string;
  onClick?: () => void;
  /** `aria-disabled` (never `disabled`): it stays focusable. */
  disabled?: boolean;
  testId: string;
  className?: string;
}> = ({ label, onClick, disabled, testId, className }) => (
  <button
    type="button"
    data-testid={testId}
    aria-disabled={disabled ? true : undefined}
    onClick={onClick}
    className={setupCn(contactFormButtonClass('ghost'), 'gap-[4px]', className)}
  >
    <ChevronLeft aria-hidden="true" className="size-[16px]" />
    {label}
  </button>
);

/** An error in the form's error style: a 16px alert icon, then the text. */
export const ContactFormMessage: React.FC<{
  id?: string;
  role?: 'alert';
  testId?: string;
  children: React.ReactNode;
}> = ({ id, role, testId, children }) => (
  <p
    id={id}
    role={role}
    data-testid={testId}
    className="m-0 flex items-start gap-[6px] text-setup-row-detail text-setup-failed-fg"
  >
    <AlertCircle aria-hidden="true" className="mt-[2px] size-[16px] shrink-0" />
    <span>{children}</span>
  </p>
);

export interface ContactFieldProps {
  id: string;
  label: string;
  /** The word shown beside a required field's label; absent when optional. */
  requiredWord?: string;
  value: string;
  error?: string;
  type?: 'text' | 'email';
  autoComplete: string;
  maxLength?: number;
  onChange: (value: string) => void;
  inputRef: (element: HTMLInputElement | null) => void;
}

/** One field: a visible label above it, the input, its error line under it. */
export const ContactField: React.FC<ContactFieldProps> = ({
  id,
  label,
  requiredWord,
  value,
  error,
  type = 'text',
  autoComplete,
  maxLength,
  onChange,
  inputRef,
}) => {
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-[4px]">
      <label
        htmlFor={id}
        className="text-setup-row-detail font-medium text-setup-nav-fg"
      >
        {label}
        {requiredWord && (
          <span className="ml-[6px] font-normal text-setup-nav-fg-muted">
            {requiredWord}
          </span>
        )}
      </label>
      <Input
        id={id}
        ref={inputRef}
        type={type}
        value={value}
        autoComplete={autoComplete}
        maxLength={maxLength}
        aria-required={requiredWord ? true : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
        className={setupCn(
          'rounded-setup-md border border-setup-nav-fg-muted bg-setup-card text-setup-nav-fg',
          'focus-visible:bg-setup-card focus-visible:ring-0',
          error && 'border-2 border-setup-failed-fg',
          setupFocusRing
        )}
      />
      {error && <ContactFormMessage id={errorId}>{error}</ContactFormMessage>}
    </div>
  );
};

export interface ContactSavedViewProps {
  /** The focused line ("Ada Lovelace was added."). */
  line: string;
  /** Read after the line by screen readers only. */
  continueHint: string;
  lineRef: React.Ref<HTMLParagraphElement>;
  addAnotherLabel: string;
  backLabel: string;
  onAddAnother: () => void;
  onBack: () => void;
}

/** After a save: the focused "contact added" line, Add another, Back to choices. */
export const ContactSavedView: React.FC<ContactSavedViewProps> = ({
  line,
  continueHint,
  lineRef,
  addAnotherLabel,
  backLabel,
  onAddAnother,
  onBack,
}) => (
  <div className="flex flex-col gap-[16px]" data-testid="create-contact-saved">
    <p
      ref={lineRef}
      tabIndex={-1}
      data-testid="create-contact-saved-line"
      className="m-0 text-setup-row-title text-setup-nav-fg outline-none"
    >
      {line}
      <span className="sr-only"> {continueHint}</span>
    </p>
    <div className="flex flex-wrap gap-[12px]">
      <button
        type="button"
        data-testid="create-contact-add-another"
        onClick={onAddAnother}
        className={contactFormButtonClass('outline')}
      >
        {addAnotherLabel}
      </button>
      <BackToChoicesButton
        label={backLabel}
        onClick={onBack}
        testId="create-contact-back"
      />
    </div>
  </div>
);
