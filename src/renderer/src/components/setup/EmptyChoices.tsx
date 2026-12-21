// SPDX-License-Identifier: EUPL-1.2
/**
 * `empty-choices` (Story 90.8, DESIGN › empty-choices, EXPERIENCE › Empty
 * screens): the compact form of step 1's choices, shown on the empty contacts
 * list and the empty graph. A heading, an optional one-line description and a
 * `ChoiceList` of `ChoiceRow variant="compact"` (36px tile, no shadow), named
 * by the heading, centred and at most `setup-pane-width` (480px) wide.
 *
 * Data only: no routes, platform checks or i18n inside — the host builds the
 * rows (see `pages/contacts/NoContactsChoices`), so Epic 93 can feed it rows
 * with live states.
 */
import { useId, type ReactNode, type Ref } from 'react';
import {
  ChoiceList,
  ChoiceRow,
  type ChoiceRowAction,
  type ChoiceRowState,
  type ChoiceRowStatus,
} from './ChoiceRow';
import { setupCn, setupText } from './setupClasses';

export interface EmptyChoice {
  /** Stable id: the React key and the row's DOM id suffix. */
  id: string;
  title: string;
  /** Phrasing content only (it renders inside the primary button). */
  detail: ReactNode;
  icon?: ReactNode;
  /** Defaults to `idle`. */
  state?: ChoiceRowState;
  status?: ChoiceRowStatus;
  /** At most one action (e.g. "Try again"), the next tab stop after the row. */
  action?: ChoiceRowAction;
  note?: ReactNode;
  onActivate: () => void;
  /** The primary control, for a host that moves focus back to it. */
  primaryRef?: Ref<HTMLButtonElement>;
}

export interface EmptyChoicesProps {
  heading: string;
  description?: string;
  choices: readonly EmptyChoice[];
  className?: string;
  'data-testid'?: string;
}

export const EmptyChoices = ({
  heading,
  description,
  choices,
  className,
  'data-testid': dataTestId = 'empty-choices',
}: EmptyChoicesProps) => {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className={setupCn(
        'mx-auto flex w-full max-w-setup-pane-width flex-col gap-[16px]',
        className
      )}
      data-testid={dataTestId}
    >
      <div className="flex flex-col gap-[4px] text-center">
        <h2 id={headingId} className={setupText.rowTitle}>
          {heading}
        </h2>
        {description && <p className={setupText.rowDetail}>{description}</p>}
      </div>
      <ChoiceList labelledBy={headingId}>
        {choices.map((choice) => (
          <ChoiceRow
            key={choice.id}
            id={`empty-choice-${choice.id}`}
            title={choice.title}
            detail={choice.detail}
            icon={choice.icon}
            state={choice.state ?? 'idle'}
            status={choice.status}
            action={choice.action}
            note={choice.note}
            variant="compact"
            onActivate={choice.onActivate}
            primaryRef={choice.primaryRef}
          />
        ))}
      </ChoiceList>
    </section>
  );
};
