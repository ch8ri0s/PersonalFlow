// SPDX-License-Identifier: EUPL-1.2
/**
 * The Connect an assistant guide (Story 92.4, UX-DR11): title, lede, the
 * assistant picker and a footer (divider + Back) pinned to the bottom while
 * the list scrolls above it. Rendered inside the Settings shell (same 480px
 * column); the title takes focus on open.
 *
 * Opening and leaving it writes nothing: it only reads the host table rows
 * and the grants. What a pick opens is the caller's (`onPick`).
 *
 * Story 92.5: `entryStates` / `entryStatusWords` and `pickerRef` pass
 * through to the picker (progress on the entry, focus back to it), and
 * `children` replaces the picker (the connect results, or Story 92.6's
 * copyable setup, which focuses its own heading: the title takes focus
 * only once, at mount). Pass one child or none: an array of `null`s still
 * hides the picker. `titleId` lets the caller name its own list by the
 * guide title.
 *
 * Story 93.7: `embedded` hosts it under another title (the onboarding
 * frame's h1, named by `titleId`): no h2, lede or Back footer, and no
 * focus on mount (the frame focuses its h1).
 */
import { useEffect, useId, useRef } from 'react';
import type { ReactNode, Ref } from 'react';
import { useTranslation } from '../../hooks';
import { Button } from '../../ui';
import { getPlatform } from '../../utils/platform';
import { AssistantPicker, type AssistantPickerHandle } from './AssistantPicker';
import { useAssistantPickerData } from './useAssistantPickerData';
import type { ChoiceRowState } from '../setup';
import type { AssistantEntry } from './assistantEntries';

export interface AssistantGuideProps {
  onBack: () => void;
  onPick: (entry: AssistantEntry) => void;
  entryStates?: Readonly<Record<string, ChoiceRowState>>;
  entryStatusWords?: Readonly<Record<string, string>>;
  pickerRef?: Ref<AssistantPickerHandle>;
  /** Replaces the picker when given (the connect results or copyable setup). */
  children?: ReactNode;
  /** The title's id (defaults to a generated one). */
  titleId?: string;
  /** Disables Back (e.g. while a connect runs). */
  backDisabled?: boolean;
  /** The grants are read again whenever this changes. */
  grantsReloadKey?: unknown;
  /** Under another title (`titleId`): no h2, lede, Back or focus on mount. */
  embedded?: boolean;
}

export const AssistantGuide = ({
  onBack,
  onPick,
  entryStates,
  entryStatusWords,
  pickerRef,
  children,
  titleId: givenTitleId,
  backDisabled = false,
  grantsReloadKey,
  embedded = false,
}: AssistantGuideProps) => {
  const { t } = useTranslation();
  const generatedTitleId = useId();
  const titleId = givenTitleId ?? generatedTitleId;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { rows, grants, isLoading } = useAssistantPickerData(grantsReloadKey);

  useEffect(() => {
    if (!embedded) titleRef.current?.focus();
    // Mount only: `embedded` does not change for a mounted guide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section
      aria-labelledby={titleId}
      data-testid="assistant-guide"
      className="mx-auto flex w-full max-w-[480px] flex-col"
    >
      {!embedded && (
        <div className="flex flex-col gap-[8px] pb-[24px]">
          <h2
            id={titleId}
            ref={titleRef}
            tabIndex={-1}
            className="text-setup-step-title text-setup-nav-fg outline-none"
          >
            {t('onboarding.assistant.title')}
          </h2>
          <p className="text-setup-step-lede text-setup-nav-fg-muted">
            {t('onboarding.assistant.lede')}
          </p>
        </div>
      )}
      <div aria-busy={isLoading || undefined} className="pb-[16px]">
        {children ??
          (!isLoading && (
            <AssistantPicker
              ref={pickerRef}
              rows={rows}
              grants={grants}
              platform={getPlatform()}
              onPick={onPick}
              labelledBy={titleId}
              entryStates={entryStates}
              entryStatusWords={entryStatusWords}
            />
          ))}
      </div>
      {!embedded && (
        <div
          data-testid="assistant-guide-footer"
          className="sticky bottom-0 border-t border-setup-status-track bg-background py-[16px]"
        >
          <Button
            type="button"
            variant="outline"
            onClick={onBack}
            disabled={backDisabled}
          >
            {t('onboarding.assistant.back')}
          </Button>
        </div>
      )}
    </section>
  );
};
