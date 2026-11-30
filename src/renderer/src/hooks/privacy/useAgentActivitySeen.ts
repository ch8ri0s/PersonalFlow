// SPDX-License-Identifier: EUPL-1.2
/**
 * useAgentActivitySeen — "what did the agent see" (Story 71.6).
 *
 * Resolves a call's `entityIdsReturned` to names at render time through the
 * existing batch entity read (`kg:entity:getBatch`). Names are never stored.
 * The batch read returns current entities only, so an id that does not come
 * back was deleted or merged away: it shows as "no longer exists".
 */
import { useEffect, useState } from 'react';
import { entityDirectClient } from '../../ipc/clients';

/** One returned id, resolved now. */
export interface SeenEntity {
  id: string;
  /** False when the id did not come back: deleted or merged away. */
  exists: boolean;
  /** Null when it no longer exists or has no displayable name. */
  name: string | null;
  entityType: string | null;
}

export type AgentActivitySeenState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; entities: SeenEntity[] }
  | { status: 'error' };

/** The batch read accepts at most this many ids per call. */
const BATCH_LIMIT = 1000;

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** A display name from a projected entity (Contact, Company or other). */
export function seenEntityName(entity: Record<string, unknown>): string | null {
  const props = (entity.properties ?? {}) as Record<string, unknown>;
  const fullName = [entity.firstName, entity.lastName]
    .map(readString)
    .filter(Boolean)
    .join(' ');
  return (
    readString(entity.displayName) ??
    readString(entity.name) ??
    readString(props.display_name) ??
    readString(props.name) ??
    (fullName || null) ??
    readString(props.title)
  );
}

async function readBatch(ids: string[]): Promise<Map<string, unknown>> {
  const found = new Map<string, unknown>();
  for (let start = 0; start < ids.length; start += BATCH_LIMIT) {
    const result = await entityDirectClient.getBatch({
      ids: ids.slice(start, start + BATCH_LIMIT),
    });
    if (!result?.success || !Array.isArray(result.data)) {
      throw new Error(result?.error || 'Batch read failed');
    }
    for (const entity of result.data as Record<string, unknown>[]) {
      if (typeof entity?.id === 'string') found.set(entity.id, entity);
    }
  }
  return found;
}

/**
 * Resolve `ids` (pass null for a refused or failed call: nothing was
 * returned, nothing is read).
 */
export function useAgentActivitySeen(
  entryId: string | null,
  ids: readonly string[] | null
): AgentActivitySeenState {
  const [state, setState] = useState<AgentActivitySeenState>({
    status: 'idle',
  });
  const key = ids ? ids.join(',') : null;

  useEffect(() => {
    if (!entryId || key === null) {
      setState({ status: 'idle' });
      return;
    }
    const unique = [...new Set(key ? key.split(',') : [])];
    if (unique.length === 0) {
      setState({ status: 'ready', entities: [] });
      return;
    }
    let isMounted = true;
    setState({ status: 'loading' });
    void readBatch(unique)
      .then((found) => {
        if (!isMounted) return;
        setState({
          status: 'ready',
          entities: unique.map((id) => {
            const entity = found.get(id) as Record<string, unknown> | undefined;
            return {
              id,
              exists: entity !== undefined,
              name: entity ? seenEntityName(entity) : null,
              entityType: entity
                ? (readString(entity.entityType) ?? readString(entity.type))
                : null,
            };
          }),
        });
      })
      .catch(() => {
        if (isMounted) setState({ status: 'error' });
      });
    return () => {
      isMounted = false;
    };
  }, [entryId, key]);

  return state;
}
