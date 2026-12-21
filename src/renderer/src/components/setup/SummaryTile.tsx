// SPDX-License-Identifier: EUPL-1.2
/**
 * `summary-tile` (Story 93.9, DESIGN › summary-tile): one line of the
 * "Setup complete" screen per thing imported or set up. A 36px icon tile, a
 * title stating the result with a 20px `status-mark` and its visible words at
 * the right end of the title line, a muted detail line, and at most one 32px
 * outline button under the detail. No border, card background or shadow,
 * and never error-styled: the screen's one primary button is elsewhere.
 *
 * Presentational: the caller derives every string. `statusRef` makes the
 * status a programmatic focus target (`tabIndex=-1`, e.g. after an approval).
 * Without a `status` (a count still being read) the tile shows no mark.
 */
import type { ReactNode, Ref } from 'react';
import { ChoiceIconTile } from './ChoiceRow.parts';
import { RowActionButton } from './SetupRow';
import { StatusMark, type StatusState } from './StatusMark';
import { setupCn, setupFocusRing, setupText } from './setupClasses';

export interface SummaryTileStatus {
  /** The mark drawn (DESIGN table: "Ready" and "Connected" use Done). */
  mark: StatusState;
  /** The visible words beside the mark ("Done", "Not set up", …). */
  words: string;
}

export interface SummaryTileAction {
  label: string;
  /** Full accessible name when the label alone is ambiguous ("Approve Claude"). */
  accessibleName?: string;
  onClick: () => void;
  testId?: string;
}

export interface SummaryTileProps {
  id: string;
  /** A decorative icon (`aria-hidden`), drawn in the 36px tile. */
  icon: ReactNode;
  title: string;
  status?: SummaryTileStatus;
  detail?: string;
  /** At most one outline button. */
  action?: SummaryTileAction;
  statusRef?: Ref<HTMLDivElement>;
}

export const SummaryTile = ({
  id,
  icon,
  title,
  status,
  detail,
  action,
  statusRef,
}: SummaryTileProps) => (
  <li
    id={id}
    data-testid={id}
    data-state={status?.mark ?? 'pending'}
    className="flex items-start gap-[12px]"
  >
    <ChoiceIconTile icon={icon} variant="compact" />
    <div className="flex min-w-0 flex-1 flex-col gap-[4px]">
      <div className="flex flex-wrap items-start justify-between gap-x-[12px] gap-y-[4px]">
        <p className={setupText.rowTitle}>{title}</p>
        {status ? (
          <div
            ref={statusRef}
            tabIndex={statusRef ? -1 : undefined}
            data-testid={`${id}-status`}
            className={setupCn(
              'shrink-0 rounded-setup-sm',
              statusRef && setupFocusRing
            )}
          >
            <StatusMark
              state={status.mark}
              form="circle"
              label={status.words}
            />
          </div>
        ) : null}
      </div>
      {detail ? <p className={setupText.rowDetail}>{detail}</p> : null}
      {action ? (
        <div className="pt-[4px]">
          <RowActionButton
            data-testid={action.testId}
            aria-label={action.accessibleName}
            onClick={action.onClick}
          >
            {action.label}
          </RowActionButton>
        </div>
      ) : null}
    </div>
  </li>
);

/** The tiles' single column: 12px gaps, no card. */
export const SummaryTiles = ({
  labelledBy,
  children,
}: {
  labelledBy?: string;
  children: ReactNode;
}) => (
  <ul aria-labelledby={labelledBy} className="flex flex-col gap-[12px]">
    {children}
  </ul>
);
