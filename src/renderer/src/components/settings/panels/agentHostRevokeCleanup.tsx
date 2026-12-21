// SPDX-License-Identifier: EUPL-1.2
/**
 * What revoking one assistant cleaned up (Story 92.8), worded for its row in
 * "What assistants may do".
 *
 * `kg:settings:revokeAssistant` answers one code per step. Each becomes a
 * line: removed (the entry, the Codex skills), a step to do by hand (another
 * key, an entry PersonalFLOW did not add, an unsafe layout, Claude Desktop's
 * skills, a host without a config writer), or a leftover (the entry or the
 * skills are still there) with Try again, which repeats only the removal.
 * A leftover is announced assertively and has no red tint: the revoke
 * itself succeeded. A host's lines go away once it is no longer revoked.
 *
 * Story 92.9: `seeded` gives a revoked host's leftover kept by main (the
 * launch repair, or an earlier revoke), so the row still shows it, with Try
 * again, after leaving Settings or a restart. An answer from this session
 * wins over the seed.
 */
import {
  FC,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Button } from '../../../ui';
import { useTranslation } from '../../../hooks';
import type {
  AgentHostGrant,
  AssistantRevokeResult,
} from '../../../ipc/operations';
import type { UseAgentHostGrantsResult } from '../../../hooks/privacy/useAgentHostGrants';
import { hostsKey } from './agentHostMatrixLabels';
import { useMatrixRepairs } from './agentHostRepairs';

/** Hosts whose entry PersonalFLOW's config writer places (and removes). */
const WRITER_HOST_IDS: ReadonlySet<string> = new Set([
  'claude-desktop',
  'codex-cli',
]);

/** Whether revoking `hostId` also removes a config entry and skills. */
export function hasWriterEntry(hostId: string): boolean {
  return WRITER_HOST_IDS.has(hostId);
}

export type CleanupLineKind = 'removed' | 'manual' | 'leftover';

export interface CleanupLine {
  /** Stable within one result (the React key). */
  id: string;
  kind: CleanupLineKind;
  /** Under `settings.integrations.mcp.hosts.cleanup.`. */
  key: string;
  params: { path?: string; key?: string };
  /** A failure code, worded under `cleanup.reasons.`. */
  reason?: string;
}

type Removal = NonNullable<AssistantRevokeResult['removal']>;

function serverLines(server: Removal['server']): CleanupLine[] {
  switch (server.status) {
    case 'removed': {
      const lines: CleanupLine[] = [
        {
          id: 'server',
          kind: 'removed',
          key: 'serverRemoved',
          params: { path: server.path },
        },
      ];
      if (server.other_key) {
        lines.push({
          id: 'other-key',
          kind: 'manual',
          key: 'otherKey',
          params: { path: server.path, key: server.other_key },
        });
      }
      return lines;
    }
    case 'absent':
      return [];
    case 'manual':
      return [manualServerLine(server)];
    case 'failed':
      return [
        {
          id: 'server',
          kind: 'leftover',
          key: 'serverLeftover',
          params: { path: server.path ?? '' },
          reason: server.code,
        },
      ];
  }
}

function manualServerLine(
  server: Extract<Removal['server'], { status: 'manual' }>
): CleanupLine {
  const path = server.path ?? '';
  switch (server.reason) {
    case 'other_key':
      return {
        id: 'server',
        kind: 'manual',
        key: 'otherKey',
        params: { path, key: server.existing_key ?? '' },
      };
    case 'not_ours':
      return { id: 'server', kind: 'manual', key: 'notOurs', params: { path } };
    case 'unsupported_layout':
      return {
        id: 'server',
        kind: 'manual',
        key: 'unsupportedLayout',
        params: { path },
      };
    case 'no_row':
      return { id: 'server', kind: 'manual', key: 'noRow', params: {} };
  }
}

function skillsLines(skills: Removal['skills']): CleanupLine[] {
  switch (skills.status) {
    case 'removed':
      return [
        {
          id: 'skills',
          kind: 'removed',
          key: 'skillsRemoved',
          params: { path: skills.path },
        },
      ];
    case 'manual':
      return [
        { id: 'skills', kind: 'manual', key: 'claudeSkills', params: {} },
      ];
    case 'failed':
      return [
        {
          id: 'skills',
          kind: 'leftover',
          key: 'skillsLeftover',
          params: { path: skills.path ?? '' },
          reason: skills.code,
        },
      ];
    case 'absent':
    case 'skipped':
      return [];
  }
}

/** A revoke result as cleanup lines (none when nothing was removed). */
export function revokeCleanupLines(
  result: AssistantRevokeResult | null
): CleanupLine[] {
  const removal = result?.removal;
  if (!removal) return [];
  return [...serverLines(removal.server), ...skillsLines(removal.skills)];
}

const KNOWN_REASONS = new Set([
  'CONFIG_MALFORMED',
  'CONFIG_SYMLINK',
  'CONFIG_READ_ONLY',
  'WRITE_FAILED',
  'ENTRY_LOST_RESTART',
]);

export interface AgentHostRevokeCleanupProps {
  hostId: string;
  hostLabel: string;
  result: AssistantRevokeResult;
  busy: boolean;
  onRetry: () => void;
}

/** The cleanup lines under a revoked host's row, with Try again. */
export const AgentHostRevokeCleanup: FC<AgentHostRevokeCleanupProps> = ({
  hostId,
  hostLabel,
  result,
  busy,
  onRetry,
}) => {
  const { tSettings } = useTranslation();
  const lines = revokeCleanupLines(result);
  if (lines.length === 0) return null;
  const hasLeftover = lines.some((line) => line.kind === 'leftover');
  const word = (line: CleanupLine): string => {
    const reasonCode =
      line.reason && KNOWN_REASONS.has(line.reason)
        ? line.reason
        : 'WRITE_FAILED';
    return tSettings(hostsKey(`cleanup.${line.key}`), {
      ...line.params,
      host: hostLabel,
      reason: line.reason
        ? tSettings(hostsKey(`cleanup.reasons.${reasonCode}`))
        : '',
    });
  };
  return (
    <div
      role={hasLeftover ? 'alert' : 'status'}
      aria-live={hasLeftover ? 'assertive' : 'polite'}
      className="mt-2 space-y-2 rounded-md bg-muted p-2 text-xs text-muted-foreground"
      data-testid={`agent-host-cleanup-${hostId}`}
    >
      <ul className="space-y-1">
        {lines.map((line) => (
          <li
            key={line.id}
            data-kind={line.kind}
            data-testid={`agent-host-cleanup-${hostId}-${line.id}`}
            className="break-words"
          >
            {word(line)}
          </li>
        ))}
      </ul>
      {hasLeftover && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={onRetry}
          aria-label={tSettings(hostsKey('cleanup.retryLabel'), {
            host: hostLabel,
          })}
          data-testid={`agent-host-cleanup-retry-${hostId}`}
        >
          {tSettings(hostsKey('cleanup.retry'))}
        </Button>
      )}
    </div>
  );
};

/** A host's last revoke answer; `attempt` remounts (re-announces) its notice. */
interface KeptResult {
  result: AssistantRevokeResult;
  attempt: number;
}

/** A revoked host's leftover kept by main (Story 92.9), or `null`. */
export type SeededCleanup = (hostId: string) => AssistantRevokeResult | null;

/**
 * The matrix's per-host revoke results. `revokeWithCleanup` revokes (or, with
 * `retryRemoval`, repeats the removal) and keeps the answer for that host's
 * row; a host's answer is dropped once it is no longer revoked. Without an
 * answer, a revoked host shows its `seeded` leftover.
 */
export function useRevokeCleanup(options: {
  grants: readonly AgentHostGrant[];
  revoke: UseAgentHostGrantsResult['revoke'];
  seeded?: SeededCleanup;
}) {
  const { grants, revoke, seeded } = options;
  const revokedIds = useMemo(
    () =>
      new Set(
        grants
          .filter((grant) => grant.state === 'revoked')
          .map((grant) => grant.hostId)
      ),
    [grants]
  );
  const [results, setResults] = useState<ReadonlyMap<string, KeptResult>>(
    () => new Map()
  );

  useEffect(() => {
    setResults((current) => {
      const kept = [...current].filter(([hostId]) => revokedIds.has(hostId));
      return kept.length === current.size ? current : new Map(kept);
    });
  }, [revokedIds]);

  const revokeWithCleanup = useCallback(
    async (hostId: string, retryRemoval = false) => {
      const outcome = await revoke(hostId, { retryRemoval });
      const { saved, result } = outcome;
      setResults((current) => {
        const next = new Map(current);
        if (saved && result?.removal) {
          const attempt = (current.get(hostId)?.attempt ?? 0) + 1;
          next.set(hostId, { result, attempt });
        }
        // A retry that did not run keeps its leftover (and Try again); the
        // list re-read drops it if the host is no longer revoked.
        else if (!retryRemoval) next.delete(hostId);
        return next;
      });
      return outcome;
    },
    [revoke]
  );

  const resultFor = useCallback(
    (hostId: string): KeptResult | null => {
      const kept = results.get(hostId);
      if (kept) return kept;
      const seed = revokedIds.has(hostId) ? seeded?.(hostId) : null;
      return seed ? { result: seed, attempt: 0 } : null;
    },
    [results, revokedIds, seeded]
  );

  return { revokeWithCleanup, resultFor };
}

/**
 * The matrix's Revoke (Story 92.8): `runRevoke` revokes (or retries the
 * removal), sets the outcome note, and `renderCleanup` gives a host's
 * cleanup lines for its row. A successful retry sets no note (its row says
 * what happened) unless nothing is left to show: then the note says so.
 *
 * Story 92.9: it also owns the launch-repair wiring (`useMatrixRepairs`,
 * which reloads the grants through `reloadGrants` on
 * `app:agent-host-grants-changed`): main's leftover seeds a revoked row,
 * and `renderCleanup` adds an enabled row's repaired / failed line.
 */
export function useMatrixRevoke(options: {
  grants: readonly AgentHostGrant[];
  revoke: UseAgentHostGrantsResult['revoke'];
  isHostBusy: (hostId: string) => boolean;
  labelOf: (hostId: string) => string;
  setNote: (note: string | null) => void;
  /** Story 92.9: reloads the grant list (with the repair outcomes). */
  reloadGrants: () => void;
  /** Story 92.9: each new value re-reads the repair outcomes. */
  reloadKey: unknown;
}) {
  const { grants, revoke, isHostBusy, labelOf, setNote } = options;
  const { tSettings } = useTranslation();
  const repairs = useMatrixRepairs(options.reloadGrants, options.reloadKey);
  const { revokeWithCleanup, resultFor } = useRevokeCleanup({
    grants,
    revoke,
    seeded: repairs.leftoverFor,
  });

  const runRevoke = useCallback(
    async (hostId: string, retryRemoval = false) => {
      setNote(null);
      const { saved, result } = await revokeWithCleanup(hostId, retryRemoval);
      const host = labelOf(hostId);
      if (retryRemoval && saved) {
        if (revokeCleanupLines(result).length === 0) {
          setNote(tSettings(hostsKey('cleanup.nothingLeft'), { host }));
        }
        return;
      }
      setNote(
        tSettings(hostsKey(saved ? 'notes.revoked' : 'notes.updateFailed'), {
          host,
        })
      );
    },
    [labelOf, revokeWithCleanup, setNote, tSettings]
  );

  const renderCleanup = (grant: AgentHostGrant): ReactNode => {
    const { hostId } = grant;
    const kept = resultFor(hostId);
    return (
      <>
        {kept && (
          <AgentHostRevokeCleanup
            key={kept.attempt}
            hostId={hostId}
            hostLabel={labelOf(hostId)}
            result={kept.result}
            busy={isHostBusy(hostId)}
            onRetry={() => void runRevoke(hostId, true)}
          />
        )}
        {repairs.renderRepair(grant, labelOf(hostId))}
      </>
    );
  };

  return { runRevoke, renderCleanup };
}
