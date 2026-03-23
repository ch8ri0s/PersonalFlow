// SPDX-License-Identifier: EUPL-1.2
/**
 * Streamlined Contact Types
 *
 * Re-exports from canonical source for backward compatibility.
 * New code should import from './domain' directly.
 */

export type { StreamlinedContactData } from './domain/contact';

export type {
  WorkflowOptions,
  DuplicateContact,
  ConfirmationData,
} from './domain/merge';
