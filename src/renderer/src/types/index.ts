// SPDX-License-Identifier: EUPL-1.2
/**
 * Types - Central Export
 *
 * This file re-exports all types for backward compatibility.
 * New code should import from specific modules:
 * - import { Contact } from '@/types/domain'
 * - import { BackendContactData } from '@/types/api'
 * - import { HeaderProps } from '@/types/ui'
 */

// =============================================================================
// Domain Types (canonical source of truth)
// =============================================================================
export * from './domain';

// =============================================================================
// API Types (IPC communication)
// =============================================================================
export * from './api';

// =============================================================================
// UI Types (component props)
// =============================================================================
export * from './ui';

// =============================================================================
// Legacy Re-exports for Backward Compatibility
// =============================================================================

// These are kept for backward compatibility with existing imports.
// New code should import from './domain' directly.

// Legacy contacts.ts exports (now in domain/contact.ts)
export type {
  ContactEmail,
  ContactPhone,
  ContactMeetingId as MeetingId,
  ContactAddress,
  Contact,
  ContactNote as Note,
  EnhancementResult,
  ContactRelationship as Relationship,
  ContactUpdateResponse,
  ContactCreateResponse,
} from './domain/contact';

// Legacy entities.ts exports (now in domain/)
export type { BaseEntity } from './domain/base';
export type { Company } from './domain/company';

// Legacy streamlinedContact.ts exports (now in domain/)
export type { StreamlinedContactData } from './domain/contact';
export type {
  WorkflowOptions,
  DuplicateContact,
  ConfirmationData,
} from './domain/merge';

// Note: Some legacy types had snake_case fields. The new types use camelCase.
// If you need snake_case types for backend communication, use types from './api'.
