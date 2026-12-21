// SPDX-License-Identifier: EUPL-1.2
/** Slots of `choice-row` (Story 90.7, DESIGN › choice-row): split from ChoiceRow.tsx. */
import type { ReactNode, Ref } from 'react';
import { ChevronRight } from 'lucide-react';
import { StatusMark, type StatusState } from './StatusMark';
import { setupCn, setupFocusRing, setupText } from './setupClasses';
import { RowActionButton } from './SetupRow';

export type ChoiceRowState =
  | 'idle'
  | 'inProgress'
  | 'done'
  | 'failed'
  | 'unavailable'
  | 'notConnectedYet'
  | 'needsYourApproval';

/** `default` (44px tile, shadow), `compact` (empty-choices: 36px tile, no shadow), `picker` (no tile, no shadow). */
export type ChoiceRowVariant = 'default' | 'compact' | 'picker';

export interface ChoiceRowStatus {
  /** Overrides the state's mark (e.g. Needs attention on a Failed row the user must act on). */
  mark?: StatusState;
  words: string;
}

export interface ChoiceRowProgress {
  value: number;
  max: number;
  valueText: string;
}

export interface ChoiceRowAction {
  label: string;
  /** Full accessible name when the label alone is ambiguous ("Approve Claude"). */
  accessibleName?: string;
  onClick: () => void;
}

/** The mark each working state shows by default; idle shows none. */
const DEFAULT_MARK: Record<ChoiceRowState, StatusState | null> = {
  idle: null,
  inProgress: 'inProgress',
  done: 'done',
  failed: 'failed',
  unavailable: 'notAvailable',
  notConnectedYet: 'needsAttention',
  needsYourApproval: 'needsAttention',
};

/** In progress and Unavailable rows cannot be activated: no chevron, no hover. */
export function isInertChoice(state: ChoiceRowState): boolean {
  return state === 'inProgress' || state === 'unavailable';
}

export function choiceMark(
  state: ChoiceRowState,
  status?: ChoiceRowStatus
): StatusState | null {
  return status?.mark ?? DEFAULT_MARK[state];
}

/** Whether the primary control draws an icon tile (never on the picker). */
export const choiceHasTile = (
  icon: ReactNode,
  variant: ChoiceRowVariant
): boolean => Boolean(icon) && variant !== 'picker';

/** Left inset of the status line so it aligns with the title (16px when no tile renders). */
const STATUS_INSET: Record<ChoiceRowVariant, string> = {
  default: 'pl-[72px]',
  compact: 'pl-[64px]',
  picker: 'pl-[16px]',
};

export const ChoiceIconTile = ({
  icon,
  variant,
}: {
  icon: ReactNode;
  variant: ChoiceRowVariant;
}) => {
  if (variant === 'picker') return null;
  return (
    <span
      aria-hidden="true"
      className={setupCn(
        'inline-flex shrink-0 items-center justify-center bg-setup-icon-tile-bg text-setup-nav-fg',
        variant === 'compact'
          ? 'size-[36px] rounded-setup-md'
          : 'size-[44px] rounded-setup-lg'
      )}
    >
      {icon}
    </span>
  );
};

export const ChoiceChevron = () => {
  return (
    <ChevronRight
      size={20}
      aria-hidden="true"
      className="shrink-0 text-setup-nav-fg-muted"
    />
  );
};

interface ChoiceStatusLineProps {
  id: string;
  mark: StatusState;
  words?: string;
  variant: ChoiceRowVariant;
  hasTile: boolean;
  /** Makes the line a programmatic focus target (`tabIndex=-1`), e.g. after an approval. */
  statusRef?: Ref<HTMLDivElement>;
}

/** Status slot: a 20px mark and its words, aligned with the title. */
export const ChoiceStatusLine = ({
  id,
  mark,
  words,
  variant,
  hasTile,
  statusRef,
}: ChoiceStatusLineProps) => {
  return (
    <div
      id={id}
      ref={statusRef}
      tabIndex={statusRef ? -1 : undefined}
      className={setupCn(
        'col-start-1 row-start-3 pb-[12px] pr-[8px]',
        statusRef && setupFocusRing,
        hasTile ? STATUS_INSET[variant] : STATUS_INSET.picker
      )}
    >
      <StatusMark state={mark} form="circle" size={20} label={words} />
    </div>
  );
};

/**
 * The In progress `progress` element (In progress only); the status words carry
 * it visually. Without `progress` it is indeterminate, valued by the status words.
 */
export const ChoiceProgress = ({
  state,
  progress,
  labelledBy,
  statusWords,
}: {
  state: ChoiceRowState;
  progress?: ChoiceRowProgress;
  labelledBy: string;
  statusWords?: string;
}) => {
  if (state !== 'inProgress') return null;
  if (!progress) {
    return (
      <progress
        className="sr-only"
        aria-valuetext={statusWords}
        aria-labelledby={labelledBy}
      />
    );
  }
  return (
    <progress
      className="sr-only"
      value={progress.value}
      max={progress.max}
      aria-valuetext={progress.valueText}
      aria-labelledby={labelledBy}
    />
  );
};

export const ChoiceActionButton = ({ action }: { action: ChoiceRowAction }) => {
  return (
    <RowActionButton
      aria-label={action.accessibleName}
      onClick={action.onClick}
      className="col-start-2 row-start-3 mb-[12px] mr-[16px] self-center"
    >
      {action.label}
    </RowActionButton>
  );
};

interface ChoiceNoteProps {
  id: string;
  placement: 'end' | 'start';
  visibility: 'visible' | 'srOnly';
  children: ReactNode;
}

/** Note slot: under a divider at the end, or above the primary control (step-2 privacy note). */
export const ChoiceNote = ({
  id,
  placement,
  visibility,
  children,
}: ChoiceNoteProps) => {
  if (visibility === 'srOnly') {
    return (
      <div id={id} className="sr-only">
        {children}
      </div>
    );
  }
  return (
    <div
      id={id}
      className={setupCn(
        'col-span-2 border-setup-status-track px-[16px] py-[12px]',
        setupText.rowDetail,
        placement === 'start' ? 'row-start-1 border-b' : 'row-start-4 border-t'
      )}
    >
      {children}
    </div>
  );
};

interface ChoicePrimaryClassOptions {
  inert: boolean;
  variant: ChoiceRowVariant;
}

/**
 * The primary control's face: the row's top block (tile, title, detail,
 * chevron). It is not the button: the button holds only the title and
 * stretches over the face (`choicePrimaryButtonClass`), so its visible text is
 * exactly its name (WCAG 2.5.3, Story 93.10) while the whole face stays the
 * click target.
 */
export function choicePrimaryClass({
  inert,
  variant,
}: ChoicePrimaryClassOptions): string {
  return setupCn(
    'relative col-span-2 row-start-2 flex w-full items-center gap-[12px] rounded-setup-xl p-[16px] text-left',
    variant === 'picker' ? 'min-h-[56px]' : 'min-h-[72px]',
    !inert && 'has-[[data-choice-primary]:active]:bg-setup-status-track'
  );
}

/**
 * The button: its `::after` covers the face, so a click anywhere on it
 * activates the row, and the focus ring is drawn around the face.
 */
export function choicePrimaryButtonClass(inert: boolean): string {
  return setupCn(
    "block w-fit max-w-full text-left outline-none after:absolute after:inset-0 after:rounded-setup-xl after:content-['']",
    'focus-visible:after:outline-2 focus-visible:after:outline-solid focus-visible:after:outline-offset-2 focus-visible:after:outline-setup-focus-ring',
    inert ? 'cursor-default' : 'cursor-pointer'
  );
}

interface ChoiceRowBoxClassOptions {
  state: ChoiceRowState;
  variant: ChoiceRowVariant;
}

export function choiceRowBoxClass({
  state,
  variant,
}: ChoiceRowBoxClassOptions): string {
  const unavailable = state === 'unavailable';
  return setupCn(
    'grid list-none grid-cols-[minmax(0,1fr)_auto] items-center rounded-setup-xl border bg-setup-card transition-colors',
    unavailable
      ? 'border-dashed border-setup-pill-border'
      : 'border-setup-pill-border',
    variant === 'default' && !unavailable && 'shadow-setup-row',
    // Hover changes only the border, and only when the primary control can be activated.
    !isInertChoice(state) &&
      'has-[[data-choice-primary]:hover]:border-setup-nav-fg-muted'
  );
}

export interface ChoiceRowIds {
  title: string;
  detail: string;
  status: string;
  note: string;
}

export const choiceRowIds = (id: string): ChoiceRowIds => ({
  title: `${id}-title`,
  detail: `${id}-detail`,
  status: `${id}-status`,
  note: `${id}-note`,
});

interface ChoicePrimaryProps {
  ids: ChoiceRowIds;
  title: string;
  detail: ReactNode;
  icon?: ReactNode;
  state: ChoiceRowState;
  variant: ChoiceRowVariant;
  /** Ids of the detail, status and note; absent slots are falsy and dropped. */
  describedBy: (string | false | null)[];
  onActivate: () => void;
  primaryRef?: Ref<HTMLButtonElement>;
}

/**
 * The primary control: named by the title only, described by the other slots.
 * The button holds only the title (its visible text is its whole name, WCAG
 * 2.5.3); the tile, detail and chevron sit beside it on the face it stretches
 * over. In progress and Unavailable keep focus but use `aria-disabled` and
 * ignore clicks.
 */
export const ChoicePrimary = ({
  ids,
  title,
  detail,
  icon,
  state,
  variant,
  describedBy,
  onActivate,
  primaryRef,
}: ChoicePrimaryProps) => {
  const inert = isInertChoice(state);
  return (
    <div
      data-testid={`${ids.title}-face`}
      className={choicePrimaryClass({ inert, variant })}
    >
      {icon && <ChoiceIconTile icon={icon} variant={variant} />}
      <span className="flex min-w-0 flex-1 flex-col gap-[2px]">
        <button
          ref={primaryRef}
          type="button"
          data-choice-primary=""
          aria-labelledby={ids.title}
          aria-describedby={describedBy.filter(Boolean).join(' ')}
          aria-disabled={inert ? true : undefined}
          onClick={inert ? undefined : onActivate}
          className={choicePrimaryButtonClass(inert)}
        >
          <span
            id={ids.title}
            className={
              state === 'unavailable'
                ? setupText.rowTitleMuted
                : setupText.rowTitle
            }
          >
            {title}
          </span>
        </button>
        <span id={ids.detail} className={setupText.rowDetail}>
          {detail}
        </span>
      </span>
      {!inert && <ChoiceChevron />}
    </div>
  );
};
