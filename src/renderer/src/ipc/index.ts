// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC Client Module
 *
 * Type-safe IPC client factory and pre-configured clients for PersonalFlow.
 *
 * This module provides:
 * 1. A factory function for creating type-safe IPC clients
 * 2. Pre-configured clients for each domain (contact, company, tag)
 * 3. Type definitions for all IPC operations
 *
 * Usage:
 *   // Option 1: Use pre-configured clients (recommended)
 *   import { contactClient, companyClient, tagClient } from '@/ipc';
 *
 *   const result = await contactClient.getById('uuid-123');
 *   if (result.success) {
 *     console.log(result.data.firstName); // Type-safe!
 *   }
 *
 *   // Option 2: Create custom clients
 *   import { createIPCClient } from '@/ipc';
 *   import type { MyOperations } from './myOperations';
 *
 *   const myClient = createIPCClient<MyOperations>('my-namespace');
 *
 * Benefits:
 * - Compile-time type safety for IPC channel names
 * - Type-safe parameters and return values
 * - IDE autocomplete for all operations
 * - Centralized error handling
 * - Optional debug logging
 * - Automatic snake_case/camelCase transformation
 */

// Factory functions
export {
  createIPCClient,
  createDirectIPCClient,
  type ServiceResult,
  type IPCClientConfig,
} from './createIPCClient';

// Pre-configured clients
export {
  contactClient,
  contactEntityClient,
  companyClient,
  companyEntityClient,
  tagClient,
  tagEntityClient,
  duplicateClient,
  duplicateDirectClient,
  mergeClient,
  mergeDirectClient,
  createCustomClient,
  createCustomDirectClient,
} from './clients';

// Chat client (kg:chat:* family) — hand-written because the channel
// names don't fit the createIPCClient namespace:method pattern.
export { chatClient } from './chatClient';
export type {
  ChatClient,
  StoredChatMessage,
  SaveChatMessageInput,
  PersistedChatMessageType,
} from './chatClient';

// Operation types
export type {
  // Contact
  ContactOperations,
  ContactEntityOperations,
  // Company
  CompanyOperations,
  CompanyEntityOperations,
  CompanyDashboardItem,
  CompanyDashboardOptions,
  CompanyExtractionSuggestion,
  // Tag
  TagOperations,
  TagEntityOperations,
  TagCluster,
  TagRecommendation,
  // Duplicate Detection (Feature: 002-dedup-merge-optimization)
  DuplicateOperations,
  DuplicateDirectOperations,
  DuplicateEntityType,
  DuplicateGroupStatus,
  DuplicateDecision,
  DuplicateMember,
  DuplicateGroup,
  DuplicateGroupSummary,
  DuplicateBatch,
  BatchQueueItem,
  DuplicateGroupFilters,
  DuplicatePaginationOptions,
  DuplicateDetectionOptions,
  DuplicateScanResult,
  // Merge (Feature: 002-dedup-merge-optimization)
  MergeOperations,
  MergeDirectOperations,
  FieldSource,
  MergeFieldValue,
  MergeFieldConflict,
  MergePreview,
  MergeValidationResult,
  MergeResult,
  MergeHistoryEntry,
  EntitySnapshot,
  UndoResult,
  CanUndoResult,
} from './operations';
