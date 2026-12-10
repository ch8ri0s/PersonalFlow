// SPDX-License-Identifier: EUPL-1.2
/**
 * The copyable setup (Story 92.6, FR-L24, UX-DR31/44): what "Other
 * assistant" or a Manual setup entry opens, inside the guide in place of the
 * picker, with no dialog. Order:
 *
 * 1. the heading (`tabIndex=-1`, focused on open);
 * 2. the Codex notice (ChatGPT desktop only);
 * 3. "not tested" (untested entries) — 2 and 3 in the confirm dialog's
 *    notice style;
 * 4. the numbered steps (not while refused: the note says what to do);
 * 5. two `CopyableSnippet`s with different titles (distinct copy names):
 *    the configuration, then the Skill Pack install command — or the
 *    refusal note, or a "couldn't load" line;
 * 6. the skills link;
 * 7. the live status ({@link CopyableSetupStatus}, Story 92.7): it follows
 *    the grant of the host the snippet connects under, and a pending host
 *    gets Approve;
 * 8. "Back to the list".
 *
 * It writes nothing and grants nothing, except a confirmed approval
 * (`kg:settings:approveAssistant`). The reads are `getDatabaseInfo` and the
 * watched host's grant; every snippet comes rendered from main.
 */
import { useEffect, useId, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { SetupTextLink } from '../setup';
import {
  CopyableSnippet,
  SNIPPETS_REFUSED_KEYS,
} from '../settings/panels/MCPSettingsSection.parts';
import { AgentSkillLink } from '../settings/panels/AgentSkillView';
import type { AssistantEntry } from './assistantEntries';
import {
  copyableSetupContent,
  copyableSetupHostId,
  type CopyableSetupContent,
} from './copyableSetupContent';
import { useCopyableSetupInfo } from './useCopyableSetupInfo';
import { CopyableSetupStatus } from './CopyableSetupStatus';

const COPYABLE_KEY = 'onboarding.assistant.copyable';

export interface AssistantCopyableSetupProps {
  entry: AssistantEntry;
  /** The assistant's display name ("Other assistant" for Other). */
  name: string;
  /** Leaves the setup for the picker (the caller focuses the entry). */
  onBackToList: () => void;
  /** After an approval call (Story 92.7): the hidden Settings panel re-reads. */
  onSettled?: () => void;
}

/** A notice line, styled like the confirm dialog's notices. */
const SetupNotice = ({ id, text }: { id: string; text: string }) => (
  <p
    className="m-0 flex items-start gap-[8px] text-setup-nav-fg"
    data-testid={`assistant-copyable-notice-${id}`}
  >
    <AlertTriangle
      aria-hidden="true"
      className="mt-[2px] h-4 w-4 shrink-0 text-setup-offline-fg"
    />
    <span>{text}</span>
  </p>
);

/** The configuration and install command, or why they are not shown. */
const CopyableSnippets = ({
  content,
  failed,
}: {
  content: CopyableSetupContent;
  failed: boolean;
}) => {
  const { t, tSettings } = useTranslation();
  if (content.refused) {
    return (
      <p
        className="text-sm text-muted-foreground bg-muted p-2 rounded"
        data-testid="assistant-copyable-refused"
        data-reason={content.refused}
      >
        {tSettings(SNIPPETS_REFUSED_KEYS[content.refused])}
      </p>
    );
  }
  if (failed || (!content.configSnippet && !content.installCommand)) {
    return (
      <p
        className="text-sm text-muted-foreground"
        data-testid="assistant-copyable-load-failed"
      >
        {t(`${COPYABLE_KEY}.loadFailed`)}
      </p>
    );
  }
  return (
    <>
      {content.configSnippet && (
        <CopyableSnippet
          title={t(content.configTitleKey)}
          hint={t(content.configHintKey)}
          snippet={content.configSnippet}
          testId="assistant-copyable-config"
          copyTestId="assistant-copyable-config-copy"
        />
      )}
      {content.installCommand && (
        <CopyableSnippet
          title={t(`${COPYABLE_KEY}.install.title`)}
          hint={t(`${COPYABLE_KEY}.install.hint`)}
          snippet={content.installCommand}
          testId="assistant-copyable-install"
          copyTestId="assistant-copyable-install-copy"
        />
      )}
    </>
  );
};

export const AssistantCopyableSetup = ({
  entry,
  name,
  onBackToList,
  onSettled,
}: AssistantCopyableSetupProps) => {
  const { t } = useTranslation();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const setupInfo = useCopyableSetupInfo();
  const watchedHostId = copyableSetupHostId(entry);
  const content = copyableSetupContent(
    entry,
    setupInfo.status === 'ready' ? setupInfo.info : null
  );

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section
      aria-labelledby={headingId}
      data-testid="assistant-copyable-setup"
      className="flex flex-col gap-[16px]"
    >
      <h3
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="text-setup-step-title text-setup-nav-fg outline-none"
      >
        {name
          ? t(`${COPYABLE_KEY}.titleNamed`, { name })
          : t(`${COPYABLE_KEY}.title`)}
      </h3>
      {entry.labelHostId === 'chatgpt-desktop' && (
        <SetupNotice
          id="codex"
          text={t('onboarding.assistant.manualSetupCodexNotice')}
        />
      )}
      {entry.untested && (
        <SetupNotice
          id="notTested"
          text={t('onboarding.assistant.notTested')}
        />
      )}
      {setupInfo.status !== 'loading' && !content.refused && (
        <ol
          className="m-0 flex list-decimal flex-col gap-[8px] pl-[20px] text-setup-nav-fg"
          data-testid="assistant-copyable-steps"
        >
          {content.steps.map((step) => (
            <li key={step.id} data-step={step.id}>
              {t(step.key, { name })}
            </li>
          ))}
        </ol>
      )}
      <div
        className="flex flex-col gap-[12px]"
        aria-busy={setupInfo.status === 'loading' || undefined}
        data-testid="assistant-copyable-snippets"
      >
        {setupInfo.status !== 'loading' && (
          <CopyableSnippets
            content={content}
            failed={setupInfo.status === 'error'}
          />
        )}
      </div>
      <div>
        <AgentSkillLink />
      </div>
      <CopyableSetupStatus
        hostId={watchedHostId}
        name={name}
        sharesWithCodex={watchedHostId === 'codex-cli'}
        untested={entry.untested}
        onSettled={onSettled}
      />
      <div>
        <SetupTextLink onClick={onBackToList}>
          {t('onboarding.assistant.result.backToList')}
        </SetupTextLink>
      </div>
    </section>
  );
};
