// SPDX-License-Identifier: EUPL-1.2
/**
 * The ledger's host-grant snapshots (Stories 71.3 and 72.4), shared by the
 * gate and the response filter.
 *
 * - A per-host cache, cleared on every committed grant write
 *   (`AgentHostGrantService.onChange`), so a change made in the app applies
 *   to the next call without a restart. A load that straddles a change is
 *   not cached, and a `none` state is never cached.
 * - The snapshot the gate admitted a call with is remembered for that call
 *   (keyed by its dispatch context), so the response filter applies exactly
 *   the grant the gate read for the same call, even if a write lands
 *   between the gate and the filter.
 * - Story 71.9: the grant state the gate decided every call on (admitted or
 *   refused) is remembered for that call too, for the first-call notifier.
 */
import type { AgentHostState } from '../../../shared/agentSurface/agentHostGrant';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { AgentHostGrantService } from '../../../services/kg/privacy/AgentHostGrantService';
import type { AgentHostGrantSnapshot } from '../../../services/kg/privacy/agentHostGrantState';

/** The slice of `AgentHostGrantService` the snapshots read. */
export type HostGrantSnapshotSource = Pick<
  AgentHostGrantService,
  'loadState' | 'onChange'
>;

export interface HostGrantSnapshots {
  /** The host's snapshot: cached, else loaded. Throws when unreadable. */
  read(
    service: HostGrantSnapshotSource,
    hostId: AssistantHostId
  ): Promise<AgentHostGrantSnapshot>;
  /** Remember the snapshot a call was admitted with. */
  remember(call: object, snapshot: AgentHostGrantSnapshot): void;
  /** The snapshot a call was admitted with, if any. */
  forCall(call: object): AgentHostGrantSnapshot | undefined;
  /**
   * Story 71.9: remember the grant state the gate decided a call on, whether
   * it admitted or refused it (`pending` for a host it just made pending).
   */
  rememberDecision(call: object, state: AgentHostState): void;
  /** The state the gate decided a call on; undefined when it read none. */
  decisionFor(call: object): AgentHostState | undefined;
}

export function createHostGrantSnapshots(): HostGrantSnapshots {
  const cache = new Map<AssistantHostId, AgentHostGrantSnapshot>();
  const calls = new WeakMap<object, AgentHostGrantSnapshot>();
  const decisions = new WeakMap<object, AgentHostState>();
  /** Bumped by every grant change: a load that straddles one is not cached. */
  let generation = 0;
  let subscribedTo: HostGrantSnapshotSource | null = null;
  let unsubscribe: (() => void) | null = null;

  /** Follow the live grant service; a replaced one is unsubscribed. */
  function subscribe(service: HostGrantSnapshotSource): void {
    if (subscribedTo === service) return;
    unsubscribe?.();
    subscribedTo = service;
    cache.clear();
    generation += 1;
    unsubscribe = service.onChange(() => {
      cache.clear();
      generation += 1;
    });
  }

  return {
    async read(service, hostId) {
      subscribe(service);
      const cached = cache.get(hostId);
      if (cached) return cached;
      const startedAt = generation;
      const snapshot = await service.loadState(hostId);
      if (snapshot.state !== 'none' && startedAt === generation) {
        cache.set(hostId, snapshot);
      }
      return snapshot;
    },
    remember(call, snapshot) {
      calls.set(call, snapshot);
    },
    forCall(call) {
      return calls.get(call);
    },
    rememberDecision(call, state) {
      decisions.set(call, state);
    },
    decisionFor(call) {
      return decisions.get(call);
    },
  };
}
