// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.3 — "I know them": a `knows` relation from the single `User`
 * entity to a contact. Only the user sets it (the contact header's switch);
 * nothing else writes a User-origin `knows` row.
 *
 * - On creates the marker, or reopens the user's own ended marker
 *   (`is_current = 1`, `valid_to = NULL`). The 95.2 "never reopened" rule
 *   covers relations between two contacts, not this marker.
 * - Off ends it as of the given (local) date.
 * - On while on, or off while off, is a no-op success that writes nothing.
 *
 * The facade announces the written relation's endpoints on `kg:change`.
 */
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type {
  KnownPersonallyState,
  Relation,
} from '../RelationshipService.types';
import { KNOWN_PERSONALLY_RELATION_TYPE } from '../validation/personRelationRules';

/** The CRUD primitives the marker needs (`RelationshipCRUDService`). */
export interface KnownPersonallyStore {
  findUserEntityId(): string | null;
  findKnownPersonallyMarker(
    contactId: string
  ): { id: string; from_entity_id: string; is_current: boolean } | null;
  createRelation(options: {
    from: string;
    to: string;
    type: string;
  }): Promise<ServiceResult<Relation>>;
  endRelation(id: string, asOfDate: string): Promise<ServiceResult<Relation>>;
  reopenRelation(id: string): Promise<ServiceResult<Relation>>;
}

/** A set outcome: the new state, and the relation written (null: no-op). */
export interface KnownPersonallyWrite {
  state: KnownPersonallyState;
  written: Relation | null;
}

export const NO_USER_ERROR = 'No user profile exists yet';

export class KnownPersonallyService {
  constructor(private readonly store: KnownPersonallyStore) {}

  /** Whether the contact is marked: a current User → contact `knows` row. */
  get(contactId: string): ServiceResult<KnownPersonallyState> {
    try {
      const marker = this.store.findKnownPersonallyMarker(contactId);
      return {
        success: true,
        data: {
          contact_id: contactId,
          known_personally: marker?.is_current === true,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /** Switch the marker on or off; `asOfDate` is the end date when off. */
  async set(
    contactId: string,
    known: boolean,
    asOfDate: string
  ): Promise<ServiceResult<KnownPersonallyWrite>> {
    let marker: ReturnType<KnownPersonallyStore['findKnownPersonallyMarker']>;
    try {
      marker = this.store.findKnownPersonallyMarker(contactId);
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    const state: KnownPersonallyState = {
      contact_id: contactId,
      known_personally: known,
    };
    if ((marker?.is_current === true) === known) {
      return { success: true, data: { state, written: null } };
    }
    const result = await this.write(contactId, known, asOfDate, marker);
    if (!result.success || !result.data) {
      return { ...result, data: undefined };
    }
    return { success: true, data: { state, written: result.data } };
  }

  private async write(
    contactId: string,
    known: boolean,
    asOfDate: string,
    marker: { id: string } | null
  ): Promise<ServiceResult<Relation>> {
    if (!known) {
      // Only reached with a current marker (off while off is a no-op).
      return this.store.endRelation(marker!.id, asOfDate);
    }
    if (marker) return this.store.reopenRelation(marker.id);
    const userId = this.store.findUserEntityId();
    if (!userId) return { success: false, error: NO_USER_ERROR };
    return this.store.createRelation({
      from: userId,
      to: contactId,
      type: KNOWN_PERSONALLY_RELATION_TYPE,
    });
  }
}
