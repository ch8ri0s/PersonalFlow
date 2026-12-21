// SPDX-License-Identifier: EUPL-1.2
/**
 * Record timeline IPC operations (Story 11-3).
 *
 * Renderer-side (camelCase) shapes for `kg:timeline:get`, handled by
 * `src/electron/handlers/migrated/timelineHandlers.ts`. The client converts
 * keys at the bridge (AD-5); `kind` values stay snake_case because only keys
 * are transformed.
 */
import type { ServiceResult } from '../createIPCClient';

export const TIMELINE_KINDS = [
  'interaction',
  'meeting',
  'note',
  'field_update',
  'merge',
] as const;

export type TimelineKind = (typeof TIMELINE_KINDS)[number];

interface EventBase<K extends TimelineKind, D> {
  id: string;
  kind: K;
  /** ISO 8601 UTC. */
  occurredAt: string;
  data: D;
}

export type TimelineEvent =
  | EventBase<'interaction', { interactionType: string; source: string }>
  | EventBase<
      'meeting',
      { meetingId: string; title: string | null; isCancelled: boolean }
    >
  | EventBase<'note', { noteId: string; title: string | null }>
  | EventBase<
      'field_update',
      {
        field: string | null;
        oldValue: unknown;
        newValue: unknown;
        source: string | null;
        listId: string | null;
      }
    >
  | EventBase<
      'merge',
      {
        mergeId: string;
        mergedCount: number;
        sourceEntityNames: string[];
        mergedBy: string;
        strategy: string | null;
        isUndone: boolean;
      }
    >;

export interface TimelinePage {
  events: TimelineEvent[];
  nextCursor: string | null;
}

export interface TimelineOperations {
  get: (params: {
    entityId: string;
    kinds?: TimelineKind[];
    beforeCursor?: string;
    limit?: number;
  }) => Promise<ServiceResult<TimelinePage>>;
}
