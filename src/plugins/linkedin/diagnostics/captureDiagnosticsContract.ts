// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Capture-diagnostics contract (Story 57.2).
 *
 * The ONE definition of the aggregate snapshot the LinkedIn Chrome
 * extension pushes to the app, shared by both halves of the path:
 * - the HTTP WRITE path (`POST /api/linkedin/diagnostics`, validated in
 *   `server/linkedinApiHandlers.ts`);
 * - the IPC READ path (`linkedin:getCaptureDiagnostics` in
 *   `handlers/linkedinHandlers.ts`).
 *
 * It lives here rather than inside the HTTP body-parsing module so the read
 * path does not have to import a request handler to learn the storage shape.
 *
 * Wire/storage is snake_case; the renderer projection is camelCase
 * (`toCaptureDiagnostics`) because the LinkedIn IPC client runs with
 * transforms disabled.
 */

import { z } from 'zod';

/**
 * Settings key holding the single latest diagnostics snapshot. One JSON row,
 * overwritten on change — an aggregate readout, never a history.
 */
export const LINKEDIN_CAPTURE_DIAGNOSTICS_SETTING_KEY =
  'linkedin.capture_diagnostics';

/** Upper bound on any counter — a rolling window can never realistically
 * exceed this, so anything larger is a malformed/hostile payload. */
const MAX_DIAGNOSTIC_COUNT = 1_000_000;

const boundedCount = z.number().int().min(0).max(MAX_DIAGNOSTIC_COUNT);

const snapshotFields = {
  schema_version: z.literal(1),
  window: z.number().int().min(1).max(MAX_DIAGNOSTIC_COUNT),
  counts: z
    .object({
      voyager: boundedCount,
      dom: boundedCount,
      manual_edit: boundedCount,
    })
    .strict(),
  selector_failures: boundedCount,
  queue_depth: boundedCount,
  overflow: z
    .object({
      total_dropped: boundedCount,
      last_dropped_count: boundedCount,
      last_overflow_at: z.number().int().min(0).nullable(),
    })
    .strict(),
};

/**
 * Cross-field invariants. Bounding each number independently is not enough:
 * `{window: 50, counts.voyager: 999999}` would validate and the panel would
 * render "Based on the last 999999 of up to 50 captures", and a
 * `selector_failures` above `counts.dom` would print a failure count larger
 * than the DOM captures that could have produced it.
 */
interface CountShape {
  window: number;
  counts: { voyager: number; dom: number; manual_edit: number };
  selector_failures: number;
}

const totalWithinWindow = (s: CountShape): boolean =>
  s.counts.voyager + s.counts.dom + s.counts.manual_edit <= s.window;

const failuresWithinDomCaptures = (s: CountShape): boolean =>
  s.selector_failures <= s.counts.dom;

function withInvariants<T extends z.ZodType<CountShape, any, any>>(schema: T) {
  return schema
    .refine(totalWithinWindow, {
      message: 'total captures exceed the declared window',
      path: ['counts'],
    })
    .refine(failuresWithinDomCaptures, {
      message: 'selector_failures exceeds counts.dom',
      path: ['selector_failures'],
    });
}

/**
 * Wire shape of the snapshot the extension POSTs.
 *
 * `.strict()` everywhere: an unknown key means the extension and the app
 * disagree about the contract, and `schema_version` pins which contract
 * this build understands.
 *
 * Note there is deliberately NO `selector_failure_rate` on the wire — the
 * rate is derived from `selector_failures / counts.dom` by the renderer's
 * `computeSelectorFailureRate`, which is the single source of truth. Sending
 * a precomputed rate as well would let the two diverge.
 */
export const diagnosticsSnapshotSchema = withInvariants(
  z.object(snapshotFields).strict()
);

/** The snapshot as persisted: the validated push plus a server-stamped
 * arrival time (the extension's clock is never trusted for freshness). */
export const persistedDiagnosticsSnapshotSchema = withInvariants(
  z.object({ ...snapshotFields, received_at: z.number().int().min(0) }).strict()
);

export type DiagnosticsSnapshot = z.infer<typeof diagnosticsSnapshotSchema>;
export type PersistedDiagnosticsSnapshot = z.infer<
  typeof persistedDiagnosticsSnapshotSchema
>;

/** Renderer-facing (camelCase) projection of the persisted snapshot. */
export interface CaptureDiagnostics {
  schemaVersion: number;
  window: number;
  counts: { voyager: number; dom: number; manualEdit: number };
  selectorFailures: number;
  queueDepth: number;
  overflow: {
    totalDropped: number;
    lastDroppedCount: number;
    lastOverflowAt: number | null;
  };
  receivedAt: number;
}

/** snake_case wire/storage shape → camelCase renderer shape. */
export function toCaptureDiagnostics(
  snapshot: PersistedDiagnosticsSnapshot
): CaptureDiagnostics {
  return {
    schemaVersion: snapshot.schema_version,
    window: snapshot.window,
    counts: {
      voyager: snapshot.counts.voyager,
      dom: snapshot.counts.dom,
      manualEdit: snapshot.counts.manual_edit,
    },
    selectorFailures: snapshot.selector_failures,
    queueDepth: snapshot.queue_depth,
    overflow: {
      totalDropped: snapshot.overflow.total_dropped,
      lastDroppedCount: snapshot.overflow.last_dropped_count,
      lastOverflowAt: snapshot.overflow.last_overflow_at,
    },
    receivedAt: snapshot.received_at,
  };
}

/** Everything that actually carries information, i.e. all of it but the
 * server-stamped arrival time. */
function meaningfulPart(snapshot: PersistedDiagnosticsSnapshot): string {
  const { received_at: _receivedAt, ...rest } = snapshot;
  return JSON.stringify([
    rest.schema_version,
    rest.window,
    rest.counts.voyager,
    rest.counts.dom,
    rest.counts.manual_edit,
    rest.selector_failures,
    rest.queue_depth,
    rest.overflow.total_dropped,
    rest.overflow.last_dropped_count,
    rest.overflow.last_overflow_at,
  ]);
}

/**
 * Change guard for the persistence layer.
 *
 * The extension pushes on a ~60s alarm, and an idle browser produces a
 * byte-identical snapshot every time. Writing it would run a
 * queryEntities + updateEntity pair AND emit an `'updated'` entity event
 * that fans out to every plugin listener — once a minute, forever, for no
 * new information. `stored` is `unknown` because it comes back from the
 * settings service untyped; anything that fails validation counts as "not
 * equivalent" so a corrupt row is replaced rather than pinned.
 */
export function isEquivalentDiagnosticsSnapshot(
  stored: unknown,
  incoming: PersistedDiagnosticsSnapshot
): boolean {
  const parsed = persistedDiagnosticsSnapshotSchema.safeParse(stored);
  if (!parsed.success) return false;
  return meaningfulPart(parsed.data) === meaningfulPart(incoming);
}
