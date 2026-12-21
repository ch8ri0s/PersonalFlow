// SPDX-License-Identifier: EUPL-1.2
/**
 * `choice-row` (Story 90.7, DESIGN › choice-row, UX-DR20/UX-DR21): a card
 * container (not a button) with four slots: the primary button, a status
 * line, at most one action (the next tab stop after the primary control) and
 * a note. The primary button is named by the title only and described by the
 * detail, status and note. It holds only the title and stretches over the
 * row's face (tile, title, detail, chevron), so its visible text is its whole
 * name (WCAG 2.5.3, Story 93.10). In progress and Unavailable rows use
 * `aria-disabled` (never `disabled`): they stay focusable and ignore clicks.
 */
import type { ReactNode, Ref } from 'react';
import {
  ChoiceActionButton,
  ChoiceNote,
  ChoicePrimary,
  ChoiceProgress,
  ChoiceStatusLine,
  choiceHasTile,
  choiceMark,
  choiceRowBoxClass,
  choiceRowIds,
  type ChoiceRowAction,
  type ChoiceRowProgress,
  type ChoiceRowState,
  type ChoiceRowStatus,
  type ChoiceRowVariant,
} from './ChoiceRow.parts';

export type {
  ChoiceRowAction,
  ChoiceRowProgress,
  ChoiceRowState,
  ChoiceRowStatus,
  ChoiceRowVariant,
} from './ChoiceRow.parts';

export interface ChoiceListProps {
  /** Id of the element that names the list (the step title). */
  labelledBy: string;
  children: ReactNode;
}

export const ChoiceList = ({ labelledBy, children }: ChoiceListProps) => {
  return (
    <ul
      aria-labelledby={labelledBy}
      className="m-0 flex list-none flex-col gap-[12px] p-0"
    >
      {children}
    </ul>
  );
};

export interface ChoiceRowProps {
  id: string;
  title: string;
  /** Phrasing content only, no interactive elements: it renders under the primary button's click area (put links in `action` or `note`). */
  detail: ReactNode;
  icon?: ReactNode;
  state: ChoiceRowState;
  status?: ChoiceRowStatus;
  /** In progress only: rendered as a `progress` element with a text value. */
  progress?: ChoiceRowProgress;
  action?: ChoiceRowAction;
  note?: ReactNode;
  /** `start` puts the note before the primary control (the step-2 privacy note). */
  notePlacement?: 'end' | 'start';
  noteVisibility?: 'visible' | 'srOnly';
  variant?: ChoiceRowVariant;
  onActivate: () => void;
  primaryRef?: Ref<HTMLButtonElement>;
  /** Makes the status line focusable by script (`tabIndex=-1`) and hands it out. */
  statusRef?: Ref<HTMLDivElement>;
}

export const ChoiceRow = ({
  id,
  state,
  status,
  progress,
  action,
  note,
  notePlacement = 'end',
  noteVisibility = 'visible',
  variant = 'default',
  statusRef,
  ...primary
}: ChoiceRowProps) => {
  const ids = choiceRowIds(id);
  const mark = choiceMark(state, status);
  const hasNote = note !== undefined && note !== null;
  const noteSlot = hasNote && (
    <ChoiceNote
      id={ids.note}
      placement={notePlacement}
      visibility={noteVisibility}
    >
      {note}
    </ChoiceNote>
  );

  return (
    <li
      data-state={state}
      aria-busy={state === 'inProgress' ? true : undefined}
      className={choiceRowBoxClass({ state, variant })}
    >
      {notePlacement === 'start' && noteSlot}
      <ChoicePrimary
        {...primary}
        ids={ids}
        state={state}
        variant={variant}
        describedBy={[ids.detail, mark && ids.status, hasNote && ids.note]}
      />
      {/* DOM order is primary, status, action, note (EXPERIENCE › Choice row);
          the status line is not focusable, so the action stays the next tab stop. */}
      {mark && (
        <ChoiceStatusLine
          id={ids.status}
          mark={mark}
          words={status?.words}
          variant={variant}
          hasTile={choiceHasTile(primary.icon, variant)}
          statusRef={statusRef}
        />
      )}
      {action && <ChoiceActionButton action={action} />}
      <ChoiceProgress
        state={state}
        progress={progress}
        labelledBy={ids.title}
        statusWords={status?.words}
      />
      {notePlacement === 'end' && noteSlot}
    </li>
  );
};
