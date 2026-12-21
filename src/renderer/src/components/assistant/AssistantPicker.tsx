// SPDX-License-Identifier: EUPL-1.2
/**
 * `assistant-picker` (Story 92.4, FR-L24, DESIGN › assistant-picker): the
 * host table rows for this platform, then "Other assistant", each a picker
 * `ChoiceRow` with a status and a "what it needs" line, and one line under
 * the list naming the assistants that cannot connect.
 *
 * Self-contained so Epic 93 can mount it with its own footer. The "not
 * tested" note is visible only on the focused or picked entry; elsewhere it
 * is `sr-only` but stays in the entry's `aria-describedby`. The focused
 * entry scrolls into view above a pinned footer (`block: 'nearest'`).
 */
import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { FocusEvent } from 'react';
import { useTranslation } from '../../hooks';
import {
  ChoiceList,
  ChoiceRow,
  setupText,
  type ChoiceRowState,
} from '../setup';
import type { AssistantPickerRow } from '../../ipc/operations';
import { agentHostLabel } from '../settings/panels/agentHostMatrixLabels';
import {
  ASSISTANT_STATUS_MARK,
  assistantNeedsKey,
  deriveAssistantEntries,
  hasNotTestedNote,
  type AssistantEntry,
  type AssistantGrantLike,
} from './assistantEntries';

export interface AssistantPickerProps {
  rows: readonly AssistantPickerRow[];
  grants: readonly AssistantGrantLike[];
  /** `window.electron.platform` (UX-DR10): picks the "needs" wording. */
  platform: string;
  /** Called with the picked entry; its `route` says what opens next. */
  onPick: (entry: AssistantEntry) => void;
  /** Id of the element that names the list (the guide title). */
  labelledBy: string;
  /**
   * Story 92.5: a working state per entry id (e.g. `inProgress` while it
   * connects). Entries not listed are `idle`.
   */
  entryStates?: Readonly<Record<string, ChoiceRowState>>;
  /** Status words for an entry with a working state (its progress text). */
  entryStatusWords?: Readonly<Record<string, string>>;
}

/** Story 92.5: lets the guide return focus to an entry (Cancel, `Esc`). */
export interface AssistantPickerHandle {
  focusEntry: (id: string) => void;
}

const STATUS_KEY = 'onboarding.assistant.statuses';

/** The entry id whose primary button holds `target`, if any. */
function entryIdOf(
  target: EventTarget | null,
  buttons: ReadonlyMap<string, HTMLButtonElement>
): string | null {
  if (!(target instanceof Node)) return null;
  for (const [id, button] of buttons) {
    if (button === target || button.contains(target)) return id;
  }
  return null;
}

export const AssistantPicker = forwardRef<
  AssistantPickerHandle,
  AssistantPickerProps
>(function AssistantPicker(
  { rows, grants, platform, onPick, labelledBy, entryStates, entryStatusWords },
  ref
) {
  const { t, tSettings } = useTranslation();
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const buttonsRef = useRef(new Map<string, HTMLButtonElement>());

  useImperativeHandle(
    ref,
    () => ({
      focusEntry: (id: string) => buttonsRef.current.get(id)?.focus(),
    }),
    []
  );

  const entries = useMemo(
    () => deriveAssistantEntries({ rows, grants }),
    [rows, grants]
  );

  // focusin / focusout (React's onFocus / onBlur bubble like them).
  const handleFocus = useCallback((event: FocusEvent<HTMLDivElement>) => {
    const id = entryIdOf(event.target, buttonsRef.current);
    if (id === null) return;
    setFocusedId(id);
    event.target.closest('li')?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  const handleBlur = useCallback((event: FocusEvent<HTMLDivElement>) => {
    if (entryIdOf(event.relatedTarget, buttonsRef.current) === null) {
      setFocusedId(null);
    }
  }, []);

  const handlePick = useCallback(
    (entry: AssistantEntry) => {
      setPickedId(entry.id);
      onPick(entry);
    },
    [onPick]
  );

  const nameOf = (entry: AssistantEntry): string =>
    entry.isOther || !entry.labelHostId
      ? t('onboarding.assistant.other')
      : agentHostLabel(entry.labelHostId, tSettings);

  const detailOf = (entry: AssistantEntry, name: string): string => {
    const needs = t(assistantNeedsKey(entry, platform), { name });
    return entry.isManual
      ? `${needs} ${t('onboarding.assistant.manualSetupDetail')}`
      : needs;
  };

  return (
    <div
      className="flex flex-col gap-[12px] [&_li]:scroll-mb-[88px] [&_li]:scroll-mt-[16px]"
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      <ChoiceList labelledBy={labelledBy}>
        {entries.map((entry) => {
          const name = nameOf(entry);
          const noteShown = entry.id === focusedId || entry.id === pickedId;
          const state = entryStates?.[entry.id] ?? 'idle';
          return (
            <ChoiceRow
              key={entry.id}
              id={`assistant-${entry.id}`}
              variant="picker"
              state={state}
              title={name}
              detail={detailOf(entry, name)}
              status={
                state === 'idle'
                  ? {
                      mark: ASSISTANT_STATUS_MARK[entry.status],
                      words: t(`${STATUS_KEY}.${entry.status}`),
                    }
                  : {
                      words:
                        entryStatusWords?.[entry.id] ??
                        t(`${STATUS_KEY}.${entry.status}`),
                    }
              }
              note={
                hasNotTestedNote(entry)
                  ? t('onboarding.assistant.notTested')
                  : undefined
              }
              noteVisibility={noteShown ? 'visible' : 'srOnly'}
              onActivate={() => handlePick(entry)}
              primaryRef={(button) => {
                if (button) buttonsRef.current.set(entry.id, button);
                else buttonsRef.current.delete(entry.id);
              }}
            />
          );
        })}
      </ChoiceList>
      <p className={setupText.rowDetail} data-testid="assistant-cannot-connect">
        {t('onboarding.assistant.cannotConnect')}
      </p>
    </div>
  );
});
