// SPDX-License-Identifier: EUPL-1.2
/**
 * Types for the macOS extension intent path — Epic 64.
 *
 * Two groups live here:
 *   - the narrow collaborator interfaces `ExtensionIntentService` depends on
 *     (only the methods it calls, so a service refactor elsewhere cannot
 *     silently widen this path's surface), and
 *   - the intent payload shapes, which mirror
 *     `specs/001-macos-extensions-phase1/contracts/rpc-schema.json`.
 *
 * snake_case throughout: these cross the Swift↔Node boundary, not the preload
 * camelCase transform.
 */
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { Entity, EntityType } from '../../../types/kg/entity.types';

// ---------------------------------------------------------------------------
// Narrow collaborator interfaces
// ---------------------------------------------------------------------------

/** Subset of the EntityService facade this service needs. */
export interface ExtensionIntentEntityService {
  /**
   * Options-form create. The two-arg `createEntity(type, data)` overload
   * treats the whole object as the property bag, so `source` and a nested
   * `properties` key would be persisted inside JSON instead of on the row.
   */
  createEntity(options: {
    type: string;
    data: Record<string, unknown>;
    source?: string;
  }): Promise<ServiceResult<Entity>>;
  getEntity(id: string): Promise<ServiceResult<Entity | null>>;
  queryEntities(
    filters: { type?: EntityType | EntityType[]; is_current?: boolean },
    options?: { limit?: number; offset?: number; order_by?: string }
  ): Promise<
    ServiceResult<{
      entities: Entity[];
      total: number;
      limit: number;
      offset: number;
    }>
  >;
}

/** Subset of the SearchService facade this service needs. */
export interface ExtensionIntentSearchService {
  search(options: {
    query: string;
    entity_types?: EntityType[];
    limit?: number;
  }): Promise<ServiceResult<Array<{ entity: Entity; score?: number }>>>;
}

/** Subset of ObservationRepository this service needs. */
export interface ExtensionIntentObservationRepository {
  create(observation: {
    id: string;
    entity_id: string;
    observation_type: string;
    category: string;
    content: string;
    properties: Record<string, unknown>;
    confidence: number;
    source: string;
  }): void;
}

export interface ExtensionIntentServiceDeps {
  entityService: ExtensionIntentEntityService | null;
  searchService: ExtensionIntentSearchService | null;
  observationRepository: ExtensionIntentObservationRepository | null;
}

// ---------------------------------------------------------------------------
// Intent payloads (snake_case — the RPC contract's shapes)
// ---------------------------------------------------------------------------

export type ExtensionIntentType =
  | 'add_contact'
  | 'log_interaction'
  | 'search_network'
  | 'capture_from_share'
  | 'get_contacts'
  | 'ping';

export interface AddContactPayload {
  source: 'url' | 'vcard';
  url?: string;
  vcard?: string;
  metadata?: {
    title?: string;
    description?: string;
    image_url?: string;
  };
}

export interface LogInteractionPayload {
  contact_id: string;
  date: string;
  type?: 'meeting' | 'call' | 'email' | 'note';
  notes?: string;
  attendees?: string[];
}

export interface SearchNetworkPayload {
  query: string;
  limit?: number;
}

export interface CaptureFromSharePayload {
  payload_type: 'url' | 'vcard' | 'text';
  url?: string;
  vcard?: string;
  text?: string;
  source_app?: string;
  selection_context?: string;
}

export interface GetContactsPayload {
  limit?: number;
  offset?: number;
}

export interface ExtensionIntentRequest {
  intent_type: ExtensionIntentType;
  payload?: Record<string, unknown>;
  /** Bundle id of the extension, when the broker could determine it. */
  source_app?: string;
}

export interface ContactSummary {
  contact_id: string;
  name: string;
  company?: string;
  headline?: string;
}
