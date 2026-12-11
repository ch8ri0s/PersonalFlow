// SPDX-License-Identifier: EUPL-1.2
/**
 * The assistant guide with its connect flow (Stories 92.5–92.7): dialog,
 * progress, results, the copyable setup and the announcements. Split out of
 * the Settings hook (Story 93.7) so the onboarding frame hosts the same flow:
 *
 * - Settings mounts it as before (own h2, lede, Back footer);
 * - `/onboarding/assistant` mounts it `embedded` under the frame's h1
 *   (`titleId`), with the frame's footer, and reads what it reached through
 *   `onOutcome` (the latest connect result, or the copyable setup shown).
 *
 * Announcements: with `announce` (the onboarding frame's one polite
 * region) a polite outcome goes through it; failures keep the guide's own
 * assertive region. Without it (Settings) the guide renders both regions.
 * The copyable setup's status region stays inside it (DW-1261, like
 * DW-1170).
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { useTranslation } from '../../hooks';
import { AssistantGuide } from './AssistantGuide';
import type { AssistantPickerHandle } from './AssistantPicker';
import { AssistantConnectDialog } from './AssistantConnectDialog';
import { AssistantConnectResults } from './AssistantConnectResults';
import { AssistantCopyableSetup } from './AssistantCopyableSetup';
import {
  useAssistantConnect,
  type AssistantConnectPhase,
} from './useAssistantConnect';
import type { AssistantEntry } from './assistantEntries';
import type { ConnectResultView } from './assistantConnectResult';
import {
  connectOutcome,
  handSetupOutcome,
  type AssistantGuideOutcome,
} from './assistantGuideOutcome';
import { agentHostLabel } from '../settings/panels/agentHostMatrixLabels';

interface AssistantConnectGuideBaseProps {
  onBack: () => void;
  onSettled: () => void;
  onSetUpLocalAi: () => void;
  /** What the guide reached: each connect result, or the copyable setup shown. */
  onOutcome?: (outcome: AssistantGuideOutcome) => void;
  /** The host's polite live region (the onboarding frame); omit for the guide's own. */
  announce?: (message: string) => void;
}

export type AssistantConnectGuideProps = AssistantConnectGuideBaseProps &
  (
    | {
        /** Hosted under another title (the onboarding frame): no h2, lede or Back. */
        embedded: true;
        /** The id of the host title naming the lists. */
        titleId: string;
      }
    | {
        embedded?: false;
        /** The title's id (defaults to a generated one). */
        titleId?: string;
      }
  );

/** The ChatGPT desktop app shares its configuration (and grant) with Codex. */
const sharesWithCodex = (entry: AssistantEntry): boolean =>
  entry.labelHostId === 'chatgpt-desktop';

/** The entry's display name; Other reads "Other assistant" (Story 92.7). */
function entryName(
  entry: AssistantEntry | null,
  tSettings: (key: string) => string
): string {
  if (entry?.isOther) return agentHostLabel('other-assistant', tSettings);
  return entry?.labelHostId ? agentHostLabel(entry.labelHostId, tSettings) : '';
}

/**
 * The copyable setup's open entry (Story 92.6). Back to the list clears it,
 * and once the picker is back its entry takes focus.
 */
function useCopyableEntry(pickerRef: RefObject<AssistantPickerHandle | null>) {
  const [copyableEntry, setCopyableEntry] = useState<AssistantEntry | null>(
    null
  );
  const focusOnListRef = useRef<string | null>(null);
  const closeCopyable = useCallback(() => {
    focusOnListRef.current = copyableEntry?.id ?? null;
    setCopyableEntry(null);
  }, [copyableEntry]);
  useEffect(() => {
    if (copyableEntry || !focusOnListRef.current) return;
    const id = focusOnListRef.current;
    focusOnListRef.current = null;
    pickerRef.current?.focusEntry(id);
  }, [copyableEntry, pickerRef]);
  return { copyableEntry, openCopyable: setCopyableEntry, closeCopyable };
}

/** Reports each connect result and each copyable setup shown (Story 93.7). */
function useOutcomeReport(options: {
  phase: AssistantConnectPhase;
  copyableEntry: AssistantEntry | null;
  name: string;
  onOutcome?: (outcome: AssistantGuideOutcome) => void;
}) {
  const { phase, copyableEntry, name, onOutcome } = options;
  const onOutcomeRef = useRef(onOutcome);
  onOutcomeRef.current = onOutcome;
  const nameRef = useRef(name);
  nameRef.current = name;

  // A new result object per connect or retry: each one is reported.
  useEffect(() => {
    if (phase.kind !== 'result') return;
    const outcome = connectOutcome(phase.entry, phase.view, nameRef.current);
    if (outcome) onOutcomeRef.current?.(outcome);
  }, [phase]);

  useEffect(() => {
    if (!copyableEntry) return;
    const outcome = handSetupOutcome(copyableEntry, nameRef.current);
    if (outcome) onOutcomeRef.current?.(outcome);
  }, [copyableEntry]);
}

/** Focus returns to the picked entry after Back to the list, Try again and the dialog. */
function useEntryFocus(options: {
  phase: AssistantConnectPhase;
  pickerRef: RefObject<AssistantPickerHandle | null>;
  lastEntryRef: RefObject<AssistantEntry | null>;
  reset: () => void;
}) {
  const { phase, pickerRef, lastEntryRef, reset } = options;

  // Back to the list: the picker returns and its entry takes focus.
  const focusEntryOnListRef = useRef(false);
  const handleBackToList = useCallback(() => {
    focusEntryOnListRef.current = true;
    reset();
  }, [reset]);
  useEffect(() => {
    if (phase.kind !== 'idle' || !focusEntryOnListRef.current) return;
    focusEntryOnListRef.current = false;
    const id = lastEntryRef.current?.id;
    if (id) pickerRef.current?.focusEntry(id);
  }, [phase.kind, pickerRef, lastEntryRef]);

  // Cancel, `Esc` and Connect all return focus to the entry (it shows the
  // progress); the results then take focus themselves.
  const handleCloseAutoFocus = useCallback(
    (event: Event) => {
      event.preventDefault();
      const id = lastEntryRef.current?.id;
      if (id) pickerRef.current?.focusEntry(id);
    },
    [pickerRef, lastEntryRef]
  );

  // Try again unmounts the results (and its focused button): the entry,
  // which shows the progress, takes focus instead of the page body.
  const connectingId = phase.kind === 'connecting' ? phase.entry.id : null;
  useEffect(() => {
    if (connectingId) pickerRef.current?.focusEntry(connectingId);
  }, [connectingId, pickerRef]);

  return { handleBackToList, handleCloseAutoFocus, connectingId };
}

export const AssistantConnectGuide = ({
  onBack,
  onSettled,
  onSetUpLocalAi,
  onOutcome,
  embedded = false,
  titleId: givenTitleId,
  announce,
}: AssistantConnectGuideProps) => {
  const { t, tSettings } = useTranslation();
  const generatedTitleId = useId();
  const titleId = givenTitleId ?? generatedTitleId;
  const pickerRef = useRef<AssistantPickerHandle>(null);
  // The last picked entry: names the dialog while it closes, and gets focus.
  const lastEntryRef = useRef<AssistantEntry | null>(null);
  // Each settle re-reads the picker's grants too (a new Connected entry).
  const [grantsReloadKey, setGrantsReloadKey] = useState(0);
  const handleSettled = useCallback(() => {
    setGrantsReloadKey((count) => count + 1);
    onSettled();
  }, [onSettled]);
  const { phase, pick, confirm, cancel, retry, reset, isBusy } =
    useAssistantConnect({ onSettled: handleSettled });
  const { copyableEntry, openCopyable, closeCopyable } =
    useCopyableEntry(pickerRef);
  const entry = phase.kind === 'idle' ? lastEntryRef.current : phase.entry;
  const name = entryName(entry, tSettings);
  useOutcomeReport({ phase, copyableEntry, name, onOutcome });
  const { handleBackToList, handleCloseAutoFocus, connectingId } =
    useEntryFocus({ phase, pickerRef, lastEntryRef, reset });

  // A pick while another one reads the switch or connects is ignored, the
  // Other / Manual setup picks (the copyable setup) included.
  const handlePick = useCallback(
    (picked: AssistantEntry) => {
      if (isBusy()) return;
      lastEntryRef.current = picked;
      if (picked.route === 'copyableSetup') openCopyable(picked);
      else pick(picked);
    },
    [isBusy, openCopyable, pick]
  );

  const view = phase.kind === 'result' ? phase.view : null;

  // One child or `undefined`: the guide shows its picker only without one.
  let guideContent: ReactNode = undefined;
  if (copyableEntry) {
    guideContent = (
      <AssistantCopyableSetup
        entry={copyableEntry}
        name={name}
        onBackToList={closeCopyable}
        onSettled={handleSettled}
      />
    );
  } else if (view) {
    guideContent = (
      <AssistantConnectResults
        view={view}
        name={name}
        labelledBy={titleId}
        onRetry={retry}
        onSetUpLocalAi={onSetUpLocalAi}
        onBackToList={handleBackToList}
      />
    );
  }

  return (
    <>
      <AssistantGuide
        onBack={onBack}
        onPick={handlePick}
        pickerRef={pickerRef}
        titleId={titleId}
        embedded={embedded}
        backDisabled={connectingId !== null}
        grantsReloadKey={grantsReloadKey}
        entryStates={
          connectingId ? { [connectingId]: 'inProgress' } : undefined
        }
        entryStatusWords={
          connectingId
            ? { [connectingId]: t('onboarding.assistant.result.connecting') }
            : undefined
        }
      >
        {guideContent}
      </AssistantGuide>
      <AssistantConnectDialog
        open={phase.kind === 'confirming'}
        name={name}
        switchOff={phase.kind === 'confirming' && phase.switchOff}
        sharesWithCodex={entry ? sharesWithCodex(entry) : false}
        untested={entry?.untested === true}
        onConfirm={confirm}
        onCancel={cancel}
        onCloseAutoFocus={handleCloseAutoFocus}
      />
      <ConnectAnnouncer view={view} name={name} announce={announce} />
    </>
  );
};

/**
 * The outcome, announced politely, or assertively for a failure. With
 * `announce`, a polite outcome goes to the host's region instead (once per
 * result).
 */
const ConnectAnnouncer = ({
  view,
  name,
  announce,
}: {
  view: ConnectResultView | null;
  name: string;
  announce?: (message: string) => void;
}) => {
  const { t } = useTranslation();
  const announcement = view ? t(view.announcement.key, { name }) : '';
  const assertive = view?.announcement.assertive === true;
  const announceRef = useRef(announce);
  announceRef.current = announce;
  const textRef = useRef(announcement);
  textRef.current = announcement;

  // Keyed on the result object: each connect or retry is announced once.
  useEffect(() => {
    if (!view || view.announcement.assertive) return;
    announceRef.current?.(textRef.current);
  }, [view]);

  return (
    <>
      {!announce && (
        <p
          className="sr-only"
          aria-live="polite"
          data-testid="assistant-announce-polite"
        >
          {assertive ? '' : announcement}
        </p>
      )}
      <p
        className="sr-only"
        aria-live="assertive"
        data-testid="assistant-announce-assertive"
      >
        {assertive ? announcement : ''}
      </p>
    </>
  );
};
