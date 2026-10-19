// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphChangePort — the one outward channel for committed graph changes
 * (AD-28, amends AD-16; Story 80.1).
 *
 * Services emit `{ entity_type, operation, entity_ids }` through a port the
 * composition root injects. They never import Electron: the Electron adapter
 * (`src/electron/graphChange/ElectronGraphChangePort.ts`) turns emissions into
 * `kg:change` broadcasts. Tests inject a recording port; compositions other
 * than Electron receive the no-op port.
 *
 * The payload carries ids and types only — never field values — so nothing a
 * service emits can leak contact data to a listener.
 */

export type GraphChangeOperation = 'created' | 'updated' | 'deleted';

export interface GraphChange {
  /** Entity type as the renderer cache keys it; the adapter lowercases it. */
  entity_type: string;
  operation: GraphChangeOperation;
  entity_ids: string[];
}

export interface GraphChangePort {
  emit(change: GraphChange): void;
}

/** Port for compositions without a renderer (MCP headless, CLI, scripts). */
export const NOOP_GRAPH_CHANGE_PORT: GraphChangePort = Object.freeze({
  emit: () => undefined,
});

export interface RecordingGraphChangePort extends GraphChangePort {
  /** Every change emitted so far, in emission order. */
  readonly changes: GraphChange[];
  clear(): void;
}

/**
 * Port that records what it receives, for unit tests asserting a service's
 * emissions (AD-28: "each service write method's test asserts its emission
 * through a recording port").
 */
export function createRecordingGraphChangePort(): RecordingGraphChangePort {
  const changes: GraphChange[] = [];
  return {
    changes,
    emit(change) {
      changes.push({ ...change, entity_ids: [...change.entity_ids] });
    },
    clear() {
      changes.length = 0;
    },
  };
}
