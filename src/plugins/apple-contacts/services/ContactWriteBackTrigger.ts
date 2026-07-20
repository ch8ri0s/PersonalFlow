// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Wires PersonalFLOW Contact edits into the Apple Contacts write-back queue.
 *
 * Before this, `WriteBackQueueService.enqueue()` had no production caller --
 * saving a synced contact's fields inside PersonalFLOW never queued anything
 * to push back to Apple Contacts, so the whole write-back pipeline (queue,
 * IPC handlers, the engine's upload connector) was unreachable from the app.
 *
 * Mirrors `EntityEmbeddingService.registerEntityEventListeners`: subscribes
 * once, for the app's lifetime, to `EntityService`'s 'updated' event (there
 * is no corresponding unsubscribe on the `EntityService` event contract).
 *
 * @module plugins/apple-contacts/services/ContactWriteBackTrigger
 */

import type {
  Entity,
  EntityEventPayload,
  EntityService,
} from '../../../services/kg/EntityService.types';
import { FIELD_MAP } from './AppleContactsWriteBack';
import type { WriteBackQueueService } from './WriteBackQueueService';
import { logger } from '../../../utils/logger';

export interface ContactWriteBackTriggerDeps {
  writeBackQueueService: WriteBackQueueService;
  settingsService: {
    getSetting(key: string): Promise<{ success: boolean; data?: unknown }>;
  };
}

/** One KG-side field that changed between the pre- and post-update snapshot. */
export interface ChangedField {
  field: string;
  oldValue: string | null;
  newValue: string | null;
}

/** Normalize a KG property value to the string-or-null shape the write-back
 * queue stores -- undefined and null both mean "no value". Objects/arrays are
 * JSON-stringified rather than passed through `String()`, which would
 * collapse every object to the literal `"[object Object]"` and silently hide
 * a real change between two different objects. */
function normalize(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/** Diff the write-back-relevant fields (`FIELD_MAP`) between two property bags. */
export function computeChangedFields(
  oldProps: Record<string, unknown>,
  newProps: Record<string, unknown>
): ChangedField[] {
  const changes: ChangedField[] = [];
  for (const field of Object.keys(FIELD_MAP)) {
    const oldValue = normalize(oldProps[field]);
    const newValue = normalize(newProps[field]);
    if (oldValue !== newValue) {
      changes.push({ field, oldValue, newValue });
    }
  }
  return changes;
}

async function isWriteBackEnabled(
  deps: ContactWriteBackTriggerDeps
): Promise<boolean> {
  try {
    const result = await deps.settingsService.getSetting(
      'macContacts.writeBackEnabled'
    );
    return result.success === true && result.data === true;
  } catch {
    return false;
  }
}

async function handleContactUpdated(
  entity: Entity,
  oldEntity: Entity,
  deps: ContactWriteBackTriggerDeps
): Promise<void> {
  if (entity.type !== 'Contact') return;
  if (!(await isWriteBackEnabled(deps))) return;
  if (!(await deps.writeBackQueueService.hasAppleSyncRecord(entity.id))) return;

  const changes = computeChangedFields(
    (oldEntity.properties as Record<string, unknown>) ?? {},
    (entity.properties as Record<string, unknown>) ?? {}
  );

  for (const change of changes) {
    try {
      await deps.writeBackQueueService.enqueue(
        entity.id,
        change.field,
        change.oldValue,
        change.newValue
      );
    } catch (error) {
      logger.warn(
        'Failed to enqueue Apple write-back for contact field change',
        {
          contactId: entity.id,
          field: change.field,
          error: error instanceof Error ? error.message : String(error),
        }
      );
    }
  }
}

/**
 * Subscribe to Contact update events so edits made inside PersonalFLOW queue
 * a write-back to Apple Contacts.
 */
export function registerContactWriteBackTrigger(
  entityService: EntityService,
  deps: ContactWriteBackTriggerDeps
): void {
  entityService.onEntityEvent(
    'updated',
    async (payload: EntityEventPayload) => {
      if (!payload.oldEntity) return;
      try {
        await handleContactUpdated(payload.entity, payload.oldEntity, deps);
      } catch (error) {
        logger.error(
          'Error handling contact updated event for Apple write-back',
          {
            entityId: payload.entity?.id,
            error: error instanceof Error ? error.message : String(error),
          }
        );
      }
    }
  );
}
