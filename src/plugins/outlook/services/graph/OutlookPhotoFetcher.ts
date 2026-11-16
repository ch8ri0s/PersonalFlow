// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookPhotoFetcher — the best-effort contact photo pass (Story 54.3).
 *
 * Runs AFTER the contact sync result, in the background. It asks the host
 * for up to `limit` photo-pending records (a live record whose stored photo
 * change key differs from the engine's `remote_version`, the Graph
 * `changeKey`) and fetches each photo, ONE AT A TIME, through the shared
 * `OutlookGraphClient` (limiter, retry, timeout, ImmutableId header):
 *
 *  - bytes → the host downscales and stores them on the raw record;
 *  - 404 → "no photo": the change key is still recorded, so it is not
 *    refetched until the contact changes;
 *  - throttling (`GraphThrottledError`, or a 429/503 the client's retries
 *    could not get past) → the pass ends; the rest stay pending;
 *  - a non-Graph error (no token, the account changed mid-pass) → the pass
 *    ends, as it would fail every remaining photo the same way;
 *  - any other Graph error → logged (never the bytes, never the contact)
 *    and left pending, so the next run retries it.
 *
 * Because "pending" is derived from the change key, only created or updated
 * contacts are fetched, a contact whose import failed is never fetched (its
 * engine version did not advance), and an unchanged photo is never refetched
 * on a resync. A backlog drains `limit` per run.
 */
import { logger } from '../../../../utils/logger';
import type { PluginContactSyncAccess } from '../../../core/types';
import {
  GraphRequestError,
  GraphThrottledError,
  type OutlookPhotoReader,
} from './OutlookGraphClient';

/** Photos fetched per run at most (owner decision 4). */
export const OUTLOOK_PHOTOS_PER_RUN = 50;

export interface OutlookPhotoPassDeps {
  /** `outlook:<Graph user id>`. */
  source: string;
  reader: OutlookPhotoReader;
  contactSync: Pick<
    PluginContactSyncAccess,
    'listPhotoPending' | 'setPhoto' | 'notifyPhotosStored'
  >;
  /** Photos per pass (default `OUTLOOK_PHOTOS_PER_RUN`). */
  limit?: number;
}

export interface OutlookPhotoPassResult {
  /** Photo requests made. */
  fetched: number;
  /** Records whose stored photo changed. */
  stored: number;
  /** Photos left pending after an error (retried next run). */
  failed: number;
  /** True when Graph throttling ended the pass early. */
  throttled: boolean;
}

function isThrottle(error: unknown): boolean {
  return (
    error instanceof GraphThrottledError ||
    (error instanceof GraphRequestError &&
      (error.status === 429 || error.status === 503))
  );
}

function errorKind(error: unknown): Record<string, unknown> {
  if (error instanceof GraphRequestError) {
    return { status: error.status, code: error.code };
  }
  return { error: error instanceof Error ? error.name : 'unknown' };
}

export class OutlookPhotoFetcher {
  constructor(private readonly deps: OutlookPhotoPassDeps) {}

  /** One serialized pass; never throws for a per-photo failure. */
  async run(): Promise<OutlookPhotoPassResult> {
    const { source, reader, contactSync } = this.deps;
    const result: OutlookPhotoPassResult = {
      fetched: 0,
      stored: 0,
      failed: 0,
      throttled: false,
    };
    const pending = contactSync.listPhotoPending(
      source,
      this.deps.limit ?? OUTLOOK_PHOTOS_PER_RUN
    );
    for (const { ident, change_key } of pending) {
      let bytes: Uint8Array | null;
      try {
        result.fetched += 1;
        bytes = await reader.getPhoto(ident);
      } catch (error) {
        if (isThrottle(error)) {
          result.throttled = true;
          logger.warn('Outlook photo pass throttled; the rest stay pending', {
            fetched: result.fetched,
          });
          break;
        }
        result.failed += 1;
        if (!(error instanceof GraphRequestError)) {
          logger.warn('Outlook photo pass stopped', errorKind(error));
          break;
        }
        logger.warn('Outlook contact photo fetch failed; retried next run', {
          ...errorKind(error),
        });
        continue;
      }
      try {
        if (contactSync.setPhoto(source, ident, change_key, bytes)) {
          result.stored += 1;
        }
      } catch (error) {
        result.failed += 1;
        logger.warn('Outlook contact photo could not be stored', {
          ...errorKind(error),
        });
      }
    }
    if (result.stored > 0) {
      contactSync.notifyPhotosStored(source, result.stored);
    }
    return result;
  }
}
