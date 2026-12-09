// SPDX-License-Identifier: EUPL-1.2
/**
 * `setup-row` (Story 90.7, DESIGN › setup-row, UX-DR23): one row of a guided
 * list. Rows sit in an `ol` and change state in place. Only Needs attention
 * shows a visible state word (a chip); every other state carries its name as
 * a visually hidden prefix before the title ("Done: ").
 */
import {
  forwardRef,
  type ComponentProps,
  type ReactNode,
  type Ref,
} from 'react';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '../../ui/shadcn/button';
import { StatusMark, useStatusName } from './StatusMark';
import { setupCn, setupFocusRing, setupText } from './setupClasses';

export type SetupRowState =
  'done' | 'inProgress' | 'waiting' | 'needsAttention' | 'failed';

export interface SetupListProps {
  /** Id of the element that names the list (the guide title). */
  labelledBy?: string;
  children: ReactNode;
}

export const SetupList = ({ labelledBy, children }: SetupListProps) => {
  return (
    <ol
      aria-labelledby={labelledBy}
      className="m-0 flex list-none flex-col divide-y divide-setup-status-track p-0"
    >
      {children}
    </ol>
  );
};

export interface SetupRowProps {
  id: string;
  state: SetupRowState;
  stepNumber: number;
  title: string;
  /** Phrasing content only, no interactive elements: it renders inside a `<p>` (put links in `action`). */
  detail?: ReactNode;
  /** Words of the Needs attention chip; defaults to the state name. */
  chipLabel?: string;
  /** At most one action: a `RowActionButton` or a `SetupTextLink`. */
  action?: ReactNode;
  /** Lets a guide move focus to the title when the row changes; makes it focusable by script. */
  titleRef?: Ref<HTMLParagraphElement>;
}

export const SetupRow = ({
  id,
  state,
  stepNumber,
  title,
  detail,
  chipLabel,
  action,
  titleRef,
}: SetupRowProps) => {
  const { t } = useTranslation();
  const stateName = useStatusName(state);
  const needsAttention = state === 'needsAttention';

  return (
    <li
      id={id}
      data-state={state}
      aria-current={state === 'inProgress' ? 'step' : undefined}
      className="flex items-start gap-[12px] py-[12px]"
    >
      <StatusMark
        state={state}
        form="circle"
        size={26}
        stepNumber={stepNumber}
        nameVisibility="none"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-[4px]">
        <div className="flex flex-wrap items-center gap-[8px]">
          <p
            ref={titleRef}
            tabIndex={titleRef ? -1 : undefined}
            className={setupCn(
              'm-0',
              state === 'waiting'
                ? setupText.rowTitleMuted
                : setupText.rowTitle,
              titleRef && setupFocusRing
            )}
          >
            {!needsAttention && (
              <span className="sr-only">
                {t('onboarding.status.srPrefix', { state: stateName })}
              </span>
            )}
            {title}
          </p>
          {needsAttention && (
            <StatusMark state="needsAttention" form="chip" label={chipLabel} />
          )}
        </div>
        {detail && (
          <p className={setupCn('m-0', setupText.rowDetail)}>{detail}</p>
        )}
        {action && <div className="mt-[4px] flex">{action}</div>}
      </div>
    </li>
  );
};

/**
 * The 32px outline action of a setup row, choice row or summary tile: the app
 * Button's `outline` variant with the setup height, radius and focus ring.
 */
export const RowActionButton = forwardRef<
  HTMLButtonElement,
  ComponentProps<'button'>
>(function RowActionButton({ className, type = 'button', ...props }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      data-slot="button"
      className={setupCn(
        buttonVariants({ variant: 'outline' }),
        'h-auto min-h-[32px] whitespace-normal rounded-setup-md px-[12px] py-[4px]',
        setupFocusRing,
        className
      )}
      {...props}
    />
  );
});

export interface SetupTextLinkProps {
  children: ReactNode;
  /** Opens the target (e.g. through a typed IPC client). */
  onClick: () => void;
  /** When given, renders an anchor; the click still goes through `onClick`. */
  href?: string;
  /** A small decorative icon before the words (e.g. an "open" icon). */
  icon?: ReactNode;
}

/** A standalone underlined text link with a 24px hit height (DESIGN › Text links). */
export const SetupTextLink = ({
  children,
  onClick,
  href,
  icon,
}: SetupTextLinkProps) => {
  const className = setupCn(
    'inline-flex min-h-setup-link-min-height items-center gap-[4px] rounded-setup-sm text-left',
    setupText.link,
    setupFocusRing
  );
  const content = (
    <>
      {icon && (
        <span aria-hidden="true" className="inline-flex">
          {icon}
        </span>
      )}
      {children}
    </>
  );

  if (href) {
    return (
      <a
        href={href}
        className={className}
        onClick={(event) => {
          event.preventDefault();
          onClick();
        }}
        // Middle-click would open the URL in a new Electron window: block it.
        onAuxClick={(event) => event.preventDefault()}
      >
        {content}
      </a>
    );
  }
  return (
    <button type="button" className={className} onClick={onClick}>
      {content}
    </button>
  );
};
