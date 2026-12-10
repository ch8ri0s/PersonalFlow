// SPDX-License-Identifier: EUPL-1.2
/**
 * The assistant guide as an in-shell view of Settings → Integrations (Story
 * 92.4, UX-DR11). The panel stays mounted but hidden while the guide shows,
 * so Back keeps its state and returns focus to the "Pick an assistant"
 * button.
 *
 * Routing a pick (Story 92.5):
 * - `confirm` (Supported or Not verified) → the connect dialog, then one
 *   `kg:settings:connectAssistant` call, progress on the entry, then the
 *   result rows;
 * - `result` (Connected) → `registerAssistant` only, no dialog, same rows,
 *   while agent access is on; with it off, the dialog as for `confirm`;
 * - `copyableSetup` (Manual setup or Other, Story 92.6) → the copyable
 *   setup in place of the picker, with no dialog; it writes nothing and
 *   grants nothing, except a confirmed approval of its waiting host (Story
 *   92.7), which re-reads like a connect. "Back to the list" returns focus
 *   to the entry. Other is named "Other assistant" (`other-assistant`).
 *
 * After a connect or Try again the hidden panel re-reads `mcp_enabled` and
 * the grants (`reloadRequest`), so a stale Off switch cannot later create
 * the `legacy-unnamed` grant.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { useTranslation } from '../../../hooks';
import { AssistantGuide } from '../../assistant/AssistantGuide';
import type { AssistantPickerHandle } from '../../assistant/AssistantPicker';
import { AssistantConnectDialog } from '../../assistant/AssistantConnectDialog';
import { AssistantConnectResults } from '../../assistant/AssistantConnectResults';
import { AssistantCopyableSetup } from '../../assistant/AssistantCopyableSetup';
import { useAssistantConnect } from '../../assistant/useAssistantConnect';
import type { AssistantEntry } from '../../assistant/assistantEntries';
import type { ConnectResultView } from '../../assistant/assistantConnectResult';
import { agentHostLabel } from './agentHostMatrixLabels';
import {
  AI_PROVIDERS_TAB,
  focusSettingsTab,
  navigateToLocalAIGuide,
} from '../../../pages/settings/settingsNavigation';
import type { MCPSettingsSectionProps } from './MCPSettingsSection';

export interface AssistantGuideView {
  /** True while the guide replaces the panel. */
  isOpen: boolean;
  /** The guide, or `null` while the panel shows. */
  guide: ReactNode;
  /** Wiring for the AI Agent Access section (opener, pick target, reload). */
  mcpSectionProps: Required<MCPSettingsSectionProps>;
}

interface ConnectGuideProps {
  onBack: () => void;
  onSettled: () => void;
  onSetUpLocalAi: () => void;
}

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

/** The guide with the connect flow: dialog, progress, results, announcements. */
const ConnectGuide = ({
  onBack,
  onSettled,
  onSetUpLocalAi,
}: ConnectGuideProps) => {
  const { t, tSettings } = useTranslation();
  const titleId = useId();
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
  }, [phase.kind]);

  // Cancel, `Esc` and Connect all return focus to the entry (it shows the
  // progress); the results then take focus themselves.
  const handleCloseAutoFocus = useCallback((event: Event) => {
    event.preventDefault();
    const id = lastEntryRef.current?.id;
    if (id) pickerRef.current?.focusEntry(id);
  }, []);

  // Try again unmounts the results (and its focused button): the entry,
  // which shows the progress, takes focus instead of the page body.
  const connectingId = phase.kind === 'connecting' ? phase.entry.id : null;
  useEffect(() => {
    if (connectingId) pickerRef.current?.focusEntry(connectingId);
  }, [connectingId]);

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
      <ConnectAnnouncer view={view} name={name} />
    </>
  );
};

/** The outcome, announced politely, or assertively for a failure. */
const ConnectAnnouncer = ({
  view,
  name,
}: {
  view: ConnectResultView | null;
  name: string;
}) => {
  const { t } = useTranslation();
  const announcement = view ? t(view.announcement.key, { name }) : '';
  const assertive = view?.announcement.assertive === true;
  return (
    <>
      <p
        className="sr-only"
        aria-live="polite"
        data-testid="assistant-announce-polite"
      >
        {assertive ? '' : announcement}
      </p>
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

export function useAssistantGuideView(): AssistantGuideView {
  const [isOpen, setIsOpen] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const [reloadRequest, setReloadRequest] = useState(0);
  const pickAssistantRef = useRef<HTMLButtonElement>(null);

  const handleBack = useCallback(() => {
    setIsOpen(false);
    setReturnFocus(true);
  }, []);

  const handleSettled = useCallback(
    () => setReloadRequest((count) => count + 1),
    []
  );

  // D5: in Settings, the local-AI path is the AI Providers guide. This panel
  // unmounts with the tab switch, so focus goes to that tab's trigger, not
  // to the hidden "Pick an assistant" button.
  const handleSetUpLocalAi = useCallback(() => {
    setIsOpen(false);
    navigateToLocalAIGuide();
    focusSettingsTab(AI_PROVIDERS_TAB);
  }, []);

  const onPickAssistant = useCallback(() => setIsOpen(true), []);

  // Runs once the panel is visible again, so its elements can take focus.
  useEffect(() => {
    if (isOpen || !returnFocus) return;
    pickAssistantRef.current?.focus();
    setReturnFocus(false);
  }, [isOpen, returnFocus]);

  return {
    isOpen,
    guide: isOpen ? (
      <ConnectGuide
        onBack={handleBack}
        onSettled={handleSettled}
        onSetUpLocalAi={handleSetUpLocalAi}
      />
    ) : null,
    mcpSectionProps: {
      onPickAssistant,
      pickAssistantRef,
      reloadRequest,
    },
  };
}
