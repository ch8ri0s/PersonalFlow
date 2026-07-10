// SPDX-License-Identifier: EUPL-1.2
/**
 * Types for the factory-pattern IPC handler task (extracted from
 * src/electron/handlers/migrated/contact/contactCRUDHandlers.ts,
 * .../utils/kgChangeBroadcast.ts, and src/utils/ServiceResultBuilder.ts).
 * READ-ONLY context — do not edit.
 */

export interface ServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

/** Payload broadcast on the 'kg:change' channel after a successful mutation. */
export interface KgChangeEvent {
  /** Lowercased entity type — this is a cache-key contract. */
  entityType: string;
  operation: 'created' | 'updated' | 'deleted';
  entityId: string;
}

export interface CreateContactParams {
  contact_data: Record<string, unknown>;
  create_relations?: boolean;
}

export interface CreatedContact {
  id: string;
}

/** The workflow service the handler delegates to. */
export interface ContactWorkflowService {
  createContact(input: {
    contact_data: Record<string, unknown>;
    create_relations: boolean;
  }): Promise<ServiceResult<{ contact: CreatedContact }>>;
}

/** Dependencies injected into the handler factory. */
export interface CreateContactDeps {
  /** null models the "service unavailable" state. */
  service: ContactWorkflowService | null;
  broadcast: (event: KgChangeEvent) => void;
}
