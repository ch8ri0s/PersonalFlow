// SPDX-License-Identifier: EUPL-1.2
/**
 * What the launch repair did (Story 92.9), for the rows of "What assistants
 * may do".
 *
 * Main keeps each host's latest outcome; `useAssistantRepairs` reads it
 * through `kg:settings:getAssistantRepairs` on mount, on each reload key and
 * whenever the matrix calls `reload` (on `app:agent-host-grants-changed`,
 * which main sends after the launch job). A line shows only while the
 * host's state matches it:
 * - `enabled`: "repaired, restart {host}" or "could not repair: {reason}
 *   ({path})" (`AgentHostRepairLine`);
 * - `revoked`: the leftover removal, handed to `useRevokeCleanup` as its
 *   seed, so the row shows it with Try again after a restart (DW-1111).
 *
 * Apart from that line, an enabled host flagged `skill_outdated` (Claude
 * Desktop, whose skill the user uploads) shows `AgentHostSkillLine`: a newer
 * skill is ready, with "Save the new skill", which saves the current Skill
 * Pack to Downloads and shows it (`kg:settings:revealSkillPack`); main then
 * clears the flag, and the line goes on the next read.
 */
import {
  FC,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { FolderOpen } from 'lucide-react';
import { Button } from '../../../ui';
import { useTranslation } from '../../../hooks';
import { appEvents, settingsClient } from '../../../ipc/clients';
import { useIPCEvent } from '../../../ipc/hooks/useIPCEvent';
import { AGENT_HOST_GRANTS_CHANGED_EVENT } from '../../../../../shared/ipcChannelAllowlist';
import type {
  AgentHostGrant,
  AssistantRepairOutcome,
  AssistantRevokeResult,
} from '../../../ipc/operations';
import { logger } from '../../../utils/logger';
import { hostsKey } from './agentHostMatrixLabels';

const REPAIR_REASONS = new Set([
  'CONFIG_MALFORMED',
  'CONFIG_SYMLINK',
  'CONFIG_READ_ONLY',
  'CONFIG_UNSUPPORTED_LAYOUT',
  'WRITE_FAILED',
  'ENTRY_LOST_RESTART',
]);

/** A host's one entry outcome (not the separate `skill_outdated` flag). */
type EntryRepairOutcome = Exclude<
  AssistantRepairOutcome,
  { status: 'skill_outdated' }
>;

/** An enabled host's line: its entry was repaired or could not be. */
type EnabledRepairOutcome = Exclude<
  EntryRepairOutcome,
  { status: 'removal_failed' }
>;

/** Main's launch-repair outcomes, keyed by host id. */
export function useAssistantRepairs(reloadKey: unknown) {
  const [outcomes, setOutcomes] = useState<
    ReadonlyMap<string, EntryRepairOutcome>
  >(() => new Map());
  const [outdatedSkills, setOutdatedSkills] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    try {
      const result = await settingsClient.getAssistantRepairs();
      if (request !== latest.current) return;
      if (result?.success && Array.isArray(result.data)) {
        const entries = new Map<string, EntryRepairOutcome>();
        const skills = new Set<string>();
        for (const outcome of result.data) {
          if (outcome.status === 'skill_outdated') skills.add(outcome.host_id);
          else entries.set(outcome.host_id, outcome);
        }
        setOutcomes(entries);
        setOutdatedSkills(skills);
      }
    } catch (error) {
      logger.warn('Assistant repairs not read', {
        error: error instanceof Error ? error.name : typeof error,
      });
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, reloadKey]);

  /** A revoked host's leftover, as a revoke answer (the cleanup seed). */
  const leftoverFor = useCallback(
    (hostId: string): AssistantRevokeResult | null => {
      const outcome = outcomes.get(hostId);
      return outcome?.status === 'removal_failed'
        ? {
            consent: { status: 'revoked', outcome: 'already' },
            removal: outcome.removal,
          }
        : null;
    },
    [outcomes]
  );

  /** An enabled host's repaired or failed line, or `null`. */
  const repairFor = useCallback(
    (grant: AgentHostGrant): EnabledRepairOutcome | null => {
      const outcome = outcomes.get(grant.hostId);
      if (grant.state !== 'enabled' || !outcome) return null;
      return outcome.status === 'removal_failed' ? null : outcome;
    },
    [outcomes]
  );

  /** Whether an enabled host's uploaded skill may be older. */
  const skillOutdatedFor = useCallback(
    (grant: AgentHostGrant): boolean =>
      grant.state === 'enabled' && outdatedSkills.has(grant.hostId),
    [outdatedSkills]
  );

  return { reload, leftoverFor, repairFor, skillOutdatedFor };
}

export interface AgentHostRepairLineProps {
  hostId: string;
  hostLabel: string;
  outcome: EnabledRepairOutcome | null;
}

/** "Repaired, restart {host}" or "could not repair" under an enabled row. */
export const AgentHostRepairLine: FC<AgentHostRepairLineProps> = ({
  hostId,
  hostLabel,
  outcome,
}) => {
  const { tSettings } = useTranslation();
  if (!outcome) return null;
  // ChatGPT desktop and Codex share the entry: name both, as the notice does.
  const host =
    hostId === 'codex-cli'
      ? tSettings(hostsKey('repair.codexHost'))
      : hostLabel;
  let text: string;
  if (outcome.status === 'repaired') {
    text = tSettings(hostsKey('repair.repaired'), { host });
  } else {
    const code = REPAIR_REASONS.has(outcome.code)
      ? outcome.code
      : 'WRITE_FAILED';
    text = tSettings(hostsKey('repair.failed'), {
      host,
      reason: tSettings(hostsKey(`repair.reasons.${code}`)),
      path: outcome.path ?? '',
    });
  }
  return (
    <p
      role="status"
      aria-live="polite"
      className="mt-2 break-words rounded-md bg-muted p-2 text-xs text-muted-foreground"
      data-kind={outcome.status}
      data-testid={`agent-host-repair-${hostId}`}
    >
      {text}
    </p>
  );
};

export interface AgentHostSkillLineProps {
  hostId: string;
  hostLabel: string;
  /** Called once the current skill is saved (main cleared the flag). */
  onSaved: () => void;
}

/** "A newer skill is ready" with "Save the new skill", under an enabled row. */
export const AgentHostSkillLine: FC<AgentHostSkillLineProps> = ({
  hostId,
  hostLabel,
  onSaved,
}) => {
  const { tSettings } = useTranslation();
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle');

  const save = async () => {
    setState('saving');
    try {
      const result = await settingsClient.revealSkillPack();
      if (result?.success) {
        setState('idle');
        onSaved();
        return;
      }
    } catch (error) {
      logger.warn('Skill Pack not saved', {
        error: error instanceof Error ? error.name : typeof error,
      });
    }
    setState('failed');
  };

  const text = [
    tSettings(hostsKey('repair.skillOutdated'), { host: hostLabel }),
    ...(state === 'failed'
      ? [tSettings(hostsKey('repair.skillNotSaved'))]
      : []),
  ].join(' ');
  return (
    <div
      className="mt-2 space-y-2 rounded-md bg-muted p-2 text-xs text-muted-foreground"
      data-testid={`agent-host-skill-${hostId}`}
    >
      <p role="status" aria-live="polite" className="break-words">
        {text}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={state === 'saving'}
        onClick={() => void save()}
        data-testid={`agent-host-skill-save-${hostId}`}
      >
        <FolderOpen aria-hidden="true" className="h-[16px] w-[16px]" />
        {tSettings(hostsKey('repair.saveSkill'))}
      </Button>
    </div>
  );
};

/**
 * The matrix's wiring: the repair outcomes, plus the one
 * `app:agent-host-grants-changed` subscription that reloads both the grants
 * (`reloadGrants`) and the outcomes. One subscription, so neither reload
 * can replace the other.
 */
export function useMatrixRepairs(reloadGrants: () => void, reloadKey: unknown) {
  const { reload, leftoverFor, repairFor, skillOutdatedFor } =
    useAssistantRepairs(reloadKey);
  const onGrantsChanged = useCallback(() => {
    reloadGrants();
    void reload();
  }, [reloadGrants, reload]);
  useIPCEvent(appEvents, AGENT_HOST_GRANTS_CHANGED_EVENT, onGrantsChanged);

  const renderRepair = (
    grant: AgentHostGrant,
    hostLabel: string
  ): ReactNode => (
    <>
      <AgentHostRepairLine
        hostId={grant.hostId}
        hostLabel={hostLabel}
        outcome={repairFor(grant)}
      />
      {skillOutdatedFor(grant) && (
        <AgentHostSkillLine
          hostId={grant.hostId}
          hostLabel={hostLabel}
          onSaved={() => void reload()}
        />
      )}
    </>
  );
  return { leftoverFor, renderRepair };
}
