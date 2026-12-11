// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 3's three `summary-tile`s (Story 93.9), in order contacts, assistant,
 * local AI, from the derived views (`useSummaryTiles`).
 *
 * - A tile for something not set up opens its guide with `{ openerStep: 3 }`
 *   ("Connect an assistant", "Set up local AI": distinct labels, outline).
 * - A hand-set-up assistant waiting at `pending` offers Approve ("Approve
 *   {name}"): the approval-mode dialog, then `kg:settings:approveAssistant`
 *   (`useRowApproval`, shared with step 2). Success puts focus on the tile's
 *   status; a failure reads "Couldn't approve. Try again." and puts focus
 *   back on Approve.
 * - Each tile announces once per state change through the frame's
 *   `announce`: never on the first read of its inputs, never on a count tick.
 */
import React, { useEffect, useRef } from 'react';
import { Bot, Cpu, Users } from 'lucide-react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import {
  SummaryTile,
  SummaryTiles,
  type SummaryTileAction,
} from '../../../components/setup/SummaryTile';
import { AssistantConnectDialog } from '../../../components/assistant/AssistantConnectDialog';
import { useOnboardingFrame } from '../frame/onboardingFrameContext';
import type { OnboardingGuide } from '../frame/onboardingSteps';
import {
  APPROVE_FAILED_KEY,
  useRowApproval,
} from '../step2/useAssistantRowApproval';
import type { SummaryTileView, TileText } from './summaryTiles';
import type { SummaryTiles as SummaryTilesData } from './useSummaryTiles';

const ICON_CLASS = 'size-[20px]';

export interface SummaryTileListProps {
  /** Id of the step `h1` that names the list. */
  labelledBy: string;
  tiles: SummaryTilesData;
  onOpenGuide: (guide: OnboardingGuide) => void;
}

/** Announces `message` once per change of the tile's `announceKey`. */
function useAnnounceTileChange(view: SummaryTileView, message: string) {
  const { announce } = useOnboardingFrame();
  const previousRef = useRef<string | null>(null);
  // Read through a ref: a new count or language alone never announces.
  const messageRef = useRef(message);
  messageRef.current = message;
  const key = view.announceKey;
  useEffect(() => {
    // An input not read yet keeps the last settled state as the baseline.
    if (key === null) return;
    const previous = previousRef.current;
    previousRef.current = key;
    if (previous !== null && previous !== key) announce(messageRef.current);
  }, [key, announce]);
}

/** The tile's guide button, when the view asks for it. */
function guideAction(
  view: SummaryTileView,
  button: 'connectAssistant' | 'setUpLocalAi',
  action: { label: string; onClick: () => void }
): SummaryTileAction | undefined {
  if (view.button !== button) return undefined;
  return { ...action, testId: `summary-${button}` };
}

export const SummaryTileList: React.FC<SummaryTileListProps> = ({
  labelledBy,
  tiles,
  onOpenGuide,
}) => {
  const { t } = useTranslation();
  const { contacts, assistant, localAi, choices } = tiles;
  const outcome = choices.session.assistant;
  const name = outcome?.name ?? '';
  const handSetupHostId = outcome?.kind === 'handSetup' ? outcome.hostId : null;
  const statusRef = useRef<HTMLDivElement>(null);
  const { approve, approveHostId, failed, start, onCloseAutoFocus } =
    useRowApproval({
      hostId: handSetupHostId,
      grant: choices.grant,
      reloadGrant: choices.reloadGrant,
      statusRef,
    });

  const say = (value: TileText) => t(value.key, value.values);
  const statusOf = (view: SummaryTileView, words?: TileText) =>
    view.status
      ? { mark: view.status.mark, words: say(words ?? view.status.words) }
      : undefined;
  const announcement = (view: SummaryTileView) =>
    t('onboarding.summary.announce', {
      title: say(view.title),
      status: view.status ? say(view.status.words) : '',
    });

  useAnnounceTileChange(contacts, announcement(contacts));
  useAnnounceTileChange(assistant, announcement(assistant));
  useAnnounceTileChange(localAi, announcement(localAi));

  const showApprove = assistant.button === 'approve' && approveHostId !== null;
  const assistantAction: SummaryTileAction | undefined = showApprove
    ? {
        label: t('onboarding.summary.approve'),
        accessibleName: t('onboarding.summary.approveLabel', { name }),
        onClick: start,
        testId: 'summary-approve',
      }
    : guideAction(assistant, 'connectAssistant', {
        label: t('onboarding.summary.connectAssistant'),
        onClick: () => onOpenGuide('assistant'),
      });
  const localAiAction = guideAction(localAi, 'setUpLocalAi', {
    label: t('onboarding.summary.setUpLocalAi'),
    onClick: () => onOpenGuide('localAi'),
  });
  const approveFailedWords: TileText | undefined =
    failed && showApprove ? { key: APPROVE_FAILED_KEY } : undefined;

  return (
    <>
      <SummaryTiles labelledBy={labelledBy}>
        <SummaryTile
          id="summary-tile-contacts"
          icon={<Users aria-hidden="true" className={ICON_CLASS} />}
          title={say(contacts.title)}
          status={statusOf(contacts)}
          detail={contacts.detail ? say(contacts.detail) : undefined}
        />
        <SummaryTile
          id="summary-tile-assistant"
          icon={<Bot aria-hidden="true" className={ICON_CLASS} />}
          title={say(assistant.title)}
          status={statusOf(assistant, approveFailedWords)}
          detail={assistant.detail ? say(assistant.detail) : undefined}
          action={assistantAction}
          statusRef={statusRef}
        />
        <SummaryTile
          id="summary-tile-local-ai"
          icon={<Cpu aria-hidden="true" className={ICON_CLASS} />}
          title={say(localAi.title)}
          status={statusOf(localAi)}
          detail={localAi.detail ? say(localAi.detail) : undefined}
          action={localAiAction}
        />
      </SummaryTiles>
      <AssistantConnectDialog
        open={approve.phase.kind === 'confirming'}
        mode="approve"
        name={name}
        switchOff={
          approve.phase.kind === 'confirming' && approve.phase.switchOff
        }
        sharesWithCodex={outcome?.sharesWithCodex === true}
        untested={outcome?.untested === true}
        onConfirm={approve.confirm}
        onCancel={approve.cancel}
        onCloseAutoFocus={onCloseAutoFocus}
      />
    </>
  );
};
