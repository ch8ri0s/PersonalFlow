// SPDX-License-Identifier: EUPL-1.2
/**
 * `status-mark` (Story 90.7, DESIGN › status-mark, UX-DR24): a round mark for
 * one of six states. The drawn mark is decorative (`aria-hidden`); the state
 * name is always text, from `onboarding.status.*`, or the caller's label,
 * which replaces it ("Connected", "512 contacts added").
 */
import { useTranslation } from 'react-i18next';
import {
  Ban,
  Check,
  Circle,
  LoaderCircle,
  TriangleAlert,
  X,
  type LucideIcon,
} from 'lucide-react';
import { setupCn, setupText } from './setupClasses';

export const STATUS_STATES = [
  'done',
  'inProgress',
  'waiting',
  'needsAttention',
  'failed',
  'notAvailable',
] as const;

export type StatusState = (typeof STATUS_STATES)[number];

/** `visible` beside the mark, `srOnly` visually hidden, `none` rendered by the caller. */
export type StatusNameVisibility = 'visible' | 'srOnly' | 'none';

export interface StatusMarkProps {
  state: StatusState;
  /** `circle` (20px, or 26px on a setup row) or `chip` (pill, icon and words). */
  form: 'circle' | 'chip';
  size?: 20 | 26;
  /** Shown inside the In progress and Waiting circles of a setup row. */
  stepNumber?: number;
  /** Replaces the state name (DESIGN: a label is drawn with its state's mark). */
  label?: string;
  /** Circle form only: a chip always shows its words. */
  nameVisibility?: StatusNameVisibility;
  id?: string;
  className?: string;
}

/** The text name of a state: the label when given, else `onboarding.status.<state>`. */
export function useStatusName(state: StatusState, label?: string): string {
  const { t } = useTranslation();
  return label ?? t(`onboarding.status.${state}`);
}

/** Colours per state (DESIGN › status-mark table). */
const STATE_TONE: Record<StatusState, string> = {
  done: 'bg-setup-success-bg text-setup-success-fg',
  inProgress: 'bg-setup-nav-fg text-setup-content-bg',
  waiting: 'border-[1.5px] border-setup-pill-border text-setup-nav-fg-muted',
  needsAttention: 'bg-setup-offline-bg text-setup-offline-fg',
  failed: 'border border-setup-failed-fg text-setup-failed-fg',
  notAvailable: 'bg-setup-status-track text-setup-nav-fg-muted',
};

const STATE_ICON: Record<StatusState, LucideIcon> = {
  done: Check,
  inProgress: LoaderCircle,
  waiting: Circle,
  needsAttention: TriangleAlert,
  failed: X,
  notAvailable: Ban,
};

const StateIcon = ({ state, px }: { state: StatusState; px: number }) => {
  const Icon = STATE_ICON[state];
  // The In progress ring turns only when motion is allowed (DESIGN, UX-DR24).
  const spin = state === 'inProgress' ? 'motion-safe:animate-spin' : undefined;
  return (
    <Icon size={px} strokeWidth={2.5} className={spin} aria-hidden="true" />
  );
};

/** Circle content: the step number (In progress, Waiting on a setup row) or the icon. */
const CircleContent = ({
  state,
  size,
  stepNumber,
}: Required<Pick<StatusMarkProps, 'state' | 'size'>> &
  Pick<StatusMarkProps, 'stepNumber'>) => {
  const numbered = state === 'inProgress' || state === 'waiting';
  if (numbered && stepNumber !== undefined) {
    return <span className="text-setup-status-label">{stepNumber}</span>;
  }
  // A Waiting circle without a number is its outline alone.
  if (state === 'waiting') return null;
  return <StateIcon state={state} px={size === 26 ? 14 : 12} />;
};

const StatusChip = ({
  state,
  name,
  id,
  className,
}: {
  state: StatusState;
  name: string;
  id?: string;
  className?: string;
}) => {
  return (
    <span
      id={id}
      data-state={state}
      className={setupCn(
        'inline-flex min-h-[24px] items-center gap-[4px] rounded-setup-full px-[8px] py-[2px] text-setup-status-label',
        STATE_TONE[state],
        className
      )}
    >
      <span data-slot="status-mark" aria-hidden="true" className="inline-flex">
        <StateIcon state={state} px={12} />
      </span>
      <span>{name}</span>
    </span>
  );
};

export const StatusMark = ({
  state,
  form,
  size = 20,
  stepNumber,
  label,
  nameVisibility = 'visible',
  id,
  className,
}: StatusMarkProps) => {
  const name = useStatusName(state, label);

  if (form === 'chip') {
    return (
      <StatusChip state={state} name={name} id={id} className={className} />
    );
  }

  return (
    <span
      id={id}
      data-state={state}
      className={setupCn('inline-flex items-center gap-[8px]', className)}
    >
      <span
        data-slot="status-mark"
        aria-hidden="true"
        className={setupCn(
          'inline-flex shrink-0 items-center justify-center rounded-setup-full',
          size === 26 ? 'size-[26px]' : 'size-[20px]',
          STATE_TONE[state]
        )}
      >
        <CircleContent state={state} size={size} stepNumber={stepNumber} />
      </span>
      {nameVisibility !== 'none' && (
        <span
          className={
            nameVisibility === 'srOnly' ? 'sr-only' : setupText.statusLabel
          }
        >
          {name}
        </span>
      )}
    </span>
  );
};
