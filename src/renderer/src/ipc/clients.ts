// SPDX-License-Identifier: EUPL-1.2
/**
 * Pre-configured IPC Clients
 *
 * Ready-to-use, type-safe IPC clients for each domain.
 * These clients provide compile-time checking for channel names and parameters.
 *
 * Usage:
 *   import { contactClient, companyClient, tagClient } from '@/ipc/clients';
 *
 *   // Type-safe call with autocomplete
 *   const result = await contactClient.getById('uuid-123');
 *   if (result.success) {
 *     console.log(result.data.firstName); // TypeScript knows this is Contact
 *   }
 *
 * Benefits over window.kg.invoke():
 * 1. Compile-time type safety for channel names
 * 2. Type-safe parameters and return values
 * 3. IDE autocomplete for all operations
 * 4. Centralized error handling
 * 5. Optional debug logging
 */

import {
  createIPCClient,
  createDirectIPCClient,
  type IPCClientConfig,
} from './createIPCClient';
import type {
  ContactOperations,
  ContactEntityOperations,
} from './operations/contactOperations';
import type {
  CompanyOperations,
  CompanyEntityOperations,
} from './operations/companyOperations';
import type {
  TagOperations,
  TagEntityOperations,
} from './operations/tagOperations';
import type {
  DuplicateOperations,
  DuplicateDirectOperations,
} from './operations/duplicateOperations';
import type {
  MergeOperations,
  MergeDirectOperations,
} from './operations/mergeOperations';
import type {
  SettingsOperations,
  SettingsDirectOperations,
} from './operations/settingsOperations';
import type { EntityOperations } from './operations/entityOperations';
import type { RelationOperations } from './operations/relationOperations';
import type { WorkflowOperations } from './operations/workflowOperations';

/**
 * Default configuration for all clients
 * Enable debug mode in development for troubleshooting
 */
const defaultConfig: IPCClientConfig = {
  debug: process.env.NODE_ENV === 'development',
  transformToSnakeCase: true,
  transformToCamelCase: true,
};

/**
 * Contact IPC Client
 *
 * Provides type-safe access to all contact operations.
 * Channel pattern: contact:${methodName}
 *
 * @example
 * ```typescript
 * // Get contact by ID
 * const result = await contactClient.getById('uuid-123');
 *
 * // Create contact
 * const newContact = await contactClient.create({
 *   firstName: 'John',
 *   lastName: 'Doe',
 *   email: 'john@example.com'
 * });
 *
 * // Search contacts
 * const searchResult = await contactClient.search({ query: 'John', limit: 10 });
 * ```
 */
export const contactClient = createIPCClient<ContactOperations>(
  'contact',
  defaultConfig
);

/**
 * Contact Entity Client (Direct API)
 *
 * Provides direct access to window.kg.entity methods for contacts.
 * Use this when you need lower-level entity operations.
 *
 * @example
 * ```typescript
 * const result = await contactEntityClient.get({ id: 'uuid-123' });
 * const contacts = await contactEntityClient.getByType({
 *   type: 'Contact',
 *   limit: 50,
 *   offset: 0
 * });
 * ```
 */
export const contactEntityClient =
  createDirectIPCClient<ContactEntityOperations>('entity', defaultConfig);

/**
 * Company IPC Client
 *
 * Provides type-safe access to all company operations.
 * Channel pattern: company:${methodName}
 *
 * @example
 * ```typescript
 * // Get company by ID
 * const result = await companyClient.getById('uuid-123');
 *
 * // Get dashboard data
 * const dashboard = await companyClient.getDashboard({
 *   search: 'tech',
 *   limit: 20
 * });
 *
 * // Get company contacts
 * const contacts = await companyClient.getContacts('company-uuid');
 * ```
 */
export const companyClient = createIPCClient<CompanyOperations>(
  'company',
  defaultConfig
);

/**
 * Company Entity Client (Direct API)
 *
 * Provides direct access to window.kg.entity methods for companies.
 */
export const companyEntityClient =
  createDirectIPCClient<CompanyEntityOperations>('entity', defaultConfig);

/**
 * Tag IPC Client
 *
 * Provides type-safe access to all tag operations.
 * Channel pattern: tag:${methodName}
 *
 * @example
 * ```typescript
 * // Get all tags
 * const result = await tagClient.getAll({ limit: 100 });
 *
 * // Create tag
 * const newTag = await tagClient.create({
 *   name: 'VIP',
 *   color: '#ff0000'
 * });
 *
 * // Add tag to entity
 * await tagClient.addToEntity({
 *   entityId: 'contact-uuid',
 *   tagId: 'tag-uuid'
 * });
 * ```
 */
export const tagClient = createIPCClient<TagOperations>('tag', defaultConfig);

/**
 * Tag Entity Client (Direct API)
 *
 * Provides direct access to window.kg.entity methods for tags.
 */
export const tagEntityClient = createDirectIPCClient<TagEntityOperations>(
  'entity',
  defaultConfig
);

/**
 * Duplicate Detection IPC Client
 *
 * Provides type-safe access to all duplicate detection operations.
 * Channel pattern: duplicate:${methodName}
 *
 * Feature: 002-dedup-merge-optimization
 *
 * @example
 * ```typescript
 * // Find all duplicate groups
 * const result = await duplicateClient.findAll({ entityType: 'Contact' });
 *
 * // Get a specific group
 * const group = await duplicateClient.getGroup('group-uuid');
 *
 * // Mark as reviewed
 * await duplicateClient.markReviewed('group-uuid', 'merge');
 * ```
 */
export const duplicateClient = createIPCClient<DuplicateOperations>(
  'duplicate',
  defaultConfig
);

/**
 * Duplicate Direct Client
 *
 * Provides direct access to window.kg.duplicate methods.
 */
export const duplicateDirectClient =
  createDirectIPCClient<DuplicateDirectOperations>('duplicate', defaultConfig);

/**
 * Merge IPC Client
 *
 * Provides type-safe access to all merge operations.
 * Channel pattern: merge:${methodName}
 *
 * Feature: 002-dedup-merge-optimization
 *
 * @example
 * ```typescript
 * // Preview a merge
 * const preview = await mergeClient.preview({
 *   primaryEntityId: 'uuid-1',
 *   duplicateEntityIds: ['uuid-2', 'uuid-3']
 * });
 *
 * // Execute the merge
 * const result = await mergeClient.execute({
 *   primaryEntityId: 'uuid-1',
 *   duplicateEntityIds: ['uuid-2', 'uuid-3'],
 *   fieldSelections: preview.data.fieldSources
 * });
 *
 * // Undo if needed
 * await mergeClient.undo(result.data.mergeId);
 * ```
 */
export const mergeClient = createIPCClient<MergeOperations>(
  'merge',
  defaultConfig
);

/**
 * Merge Direct Client
 *
 * Provides direct access to window.kg.merge methods.
 */
export const mergeDirectClient = createDirectIPCClient<MergeDirectOperations>(
  'merge',
  defaultConfig
);

/**
 * Settings IPC Client
 *
 * Provides type-safe access to all settings operations.
 * Channel pattern: kg:settings:${methodName}
 *
 * Note: Settings channels use the `kg:settings:` prefix (not just `settings:`)
 * because they are part of the core KG namespace.
 */
/**
 * Settings client uses NO case transformation because setting keys are
 * stored verbatim (mix of snake_case and camelCase in production data).
 * Transforming would corrupt key lookups.
 */
const settingsConfig: IPCClientConfig = {
  debug: process.env.NODE_ENV === 'development',
  transformToSnakeCase: false,
  transformToCamelCase: false,
};

export const settingsClient = createIPCClient<SettingsOperations>(
  'kg:settings',
  settingsConfig
);

/**
 * Settings Direct Client
 *
 * Provides direct access to window.kg.settings methods.
 */
export const settingsDirectClient =
  createDirectIPCClient<SettingsDirectOperations>('settings', settingsConfig);

/**
 * Entity IPC Client
 *
 * Provides type-safe access to entity-level operations.
 * Channel pattern: entity:${methodName}
 */
export const entityClient = createIPCClient<EntityOperations>(
  'entity',
  defaultConfig
);

/**
 * Relation IPC Client
 *
 * Provides type-safe access to relation operations.
 * Channel pattern: kg:relation:${methodName}
 */
export const relationClient = createIPCClient<RelationOperations>(
  'kg:relation',
  defaultConfig
);

/**
 * Workflow IPC Client
 *
 * Provides type-safe access to workflow operations.
 * Channel pattern: kg:workflow:${methodName}
 */
export const workflowClient = createIPCClient<WorkflowOperations>(
  'kg:workflow',
  defaultConfig
);

/**
 * Create a custom IPC client with specific configuration
 *
 * Use this when you need a client with different settings
 * (e.g., debug mode, different namespace)
 *
 * @example
 * ```typescript
 * import { createCustomClient } from '@/ipc/clients';
 * import type { ContactOperations } from '@/ipc/operations';
 *
 * // Create a debug-enabled client
 * const debugContactClient = createCustomClient<ContactOperations>('contact', {
 *   debug: true,
 *   transformToSnakeCase: true
 * });
 * ```
 */
export function createCustomClient<TOperations extends object>(
  namespace: string,
  config?: IPCClientConfig
): TOperations {
  return createIPCClient<TOperations>(namespace, {
    ...defaultConfig,
    ...config,
  });
}

/**
 * Create a custom direct API client
 */
export function createCustomDirectClient<TOperations extends object>(
  apiPath: string,
  config?: IPCClientConfig
): TOperations {
  return createDirectIPCClient<TOperations>(apiPath, {
    ...defaultConfig,
    ...config,
  });
}
