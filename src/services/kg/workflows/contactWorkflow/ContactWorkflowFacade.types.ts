// SPDX-License-Identifier: EUPL-1.2
/**
 * Public types for the Contact Workflow service facade.
 *
 * Relocated from `src/services/kg/workflows/ContactWorkflowService.ts`
 * (Phase 2.4a). The legacy file re-exports these so existing import paths
 * keep working unchanged.
 */

import type { DuplicateDetectionServiceInterface } from '../../../../types/services';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { Entity } from '../../EntityService.types';
import type { FieldUpdateSource } from '../../../../types/kg/fieldUpdate.types';
import type { Relation } from '../../RelationshipService.types';
import type { TransactionManager } from '../../TransactionManager';
import type { ValidationService } from '../../ValidationService';
import type { OpikService } from '../../integrations/OpikService';
import type { DedupeKeyService } from '../deduplication/DedupeKeyService';
import type { EntityService } from '../../EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../RelationshipServiceFacade';
import type { SearchServiceFacade } from '../../SearchServiceFacade';
import type { ContactRelationService } from '../ContactRelationService';
import type { UnifiedDedupMatcher } from '../deduplication/scoring/UnifiedDedupMatcher';
import type { GraphChangePort } from '../../graphChange/GraphChangePort';

/**
 * Narrow dependency slices for the contact-workflow modules — Phase 3.1
 * replaced the inline `any` typings with `Pick<...>` derivations from the
 * concrete facade classes. Method signatures stay synchronized with the
 * source of truth; the workflows depend only on the methods they actually
 * call, and test mocks need to satisfy only that subset.
 */
export type RelationshipServiceLike = Pick<
  RelationshipServiceFacade,
  'createRelation' | 'deleteRelation' | 'queryRelations'
>;

export type SearchServiceLike = Pick<
  SearchServiceFacade,
  'findDuplicates' | 'searchByName'
>;

export type ContactRelationServiceLike = Pick<
  ContactRelationService,
  | 'createContactRelation'
  | 'createContactRelations'
  | 'createEmailEntity'
  | 'createPhoneEntity'
  | 'createVideoAccountEntity'
  | 'isEntityOrphaned'
  | 'removeContactRelation'
  | 'updateContactRelationProperties'
>;

/**
 * Constructor dependencies for {@link ContactWorkflowFacade} — Phase 2.4b
 * options-object refactor of the original 10-positional-parameter signature.
 * Optional fields preserve the previous defaults: omitting `opikService`,
 * `dedupeKeyService`, or `duplicateDetectionService` leaves those
 * capabilities disabled (the facade and its sub-services no-op safely).
 *
 * Phase 3.1 (this PR) narrowed `relationshipService`, `searchService`, and
 * `contactRelationService` from `any` to the `Pick`-derived `Like` types
 * above — capturing the exact methods these workflows depend on without
 * coupling to the full facade surface.
 */
export interface ContactWorkflowFacadeServices {
  db: IDatabaseAccess;
  entityService: EntityService;
  relationshipService: RelationshipServiceLike;
  searchService: SearchServiceLike;
  validationService: ValidationService;
  transactionManager: TransactionManager;
  contactRelationService: ContactRelationServiceLike;
  opikService?: OpikService;
  dedupeKeyService?: DedupeKeyService;
  /** Story 4.1: Background duplicate detection. Omit to disable. */
  duplicateDetectionService?: DuplicateDetectionServiceInterface;
  /**
   * Story 52.4 Phase 3: routes the creation-time auto-merge decision
   * through the one-engine Fellegi-Sunter matcher. Optional — omitting it
   * leaves `ContactCreationWorkflow.trySimilarityDedup` on its pre-52.4
   * fallback behavior.
   */
  unifiedMatcher?: UnifiedDedupMatcher;
  /**
   * DW-303 (AD-28): announces review groups the background duplicate check
   * after a create queues. Omitted → nothing is announced.
   */
  graphChangePort?: GraphChangePort;
}

// Contact workflow types
export interface ContactCreationWorkflowOptions {
  contact_data: {
    // Both names are required unless `allow_partial_name` is set (then at
    // least one); the validator enforces it at runtime.
    first_name?: string;
    last_name?: string;
    // Email fields - accept both formats
    email?: string;
    emails?: Array<{
      address: string;
      type?: string;
      is_primary?: boolean;
      is_verified?: boolean;
    }>;
    // Phone fields - accept both formats
    phone?: string;
    phones?: Array<{
      number: string;
      type?: string;
      is_primary?: boolean;
      country_code?: string;
    }>;
    // Video account fields
    video_accounts?: Array<{
      platform: 'zoom' | 'teams' | 'google_meet' | 'webex' | 'other';
      account_id: string;
      personal_link?: string;
      display_name?: string;
      is_primary?: boolean;
      type?: 'personal' | 'work';
    }>;
    // Company field
    company?: string;
    company_id?: string;
    // Title fields - accept both job_title and title
    title?: string;
    job_title?: string;
    // LinkedIn
    linkedin_url?: string;
    // Additional fields
    notes?: string;
    tags?: string[];
    meetingIds?: string[];
    meeting_ids?: string[];
    // Any other properties passed from frontend
    properties?: Record<string, any>;
    [key: string]: any; // Accept any additional fields
  };
  auto_deduplicate?: boolean;
  skip_deduplication?: boolean;
  auto_merge?: boolean;
  create_relations?: boolean;
  /** When true, only run the duplicate check — do NOT create any entities */
  check_only?: boolean;
  user_id?: string;
  /**
   * Accept a contact that carries only ONE of `first_name` / `last_name`
   * (default false: both are required). At least one name is still required
   * and each stays capped at 100 characters. Story 54.2 contact sync opts in
   * for single-name address-book entries ("Mom", "Dentist").
   */
  allow_partial_name?: boolean;
  /**
   * Queue the per-contact background duplicate scan after creation (default
   * true). Story 54.2 contact sync opts out — its post-first-sync historical
   * sweep covers dedup instead of N per-contact scans.
   */
  background_duplicate_check?: boolean;
}

export interface ContactCreationResult {
  /**
   * The created (or merged) contact entity. `null` only during workflow
   * setup before the deduplication/creation stage writes it; readers
   * MUST narrow against null before accessing fields.
   */
  contact: Entity | null;
  was_merged: boolean;
  created_relations: Relation[];
  duplicates_found: Entity[];
  warnings: string[];
  /** Set to true when check_only found duplicates — caller should confirm before creating */
  requires_confirmation?: boolean;
}

export interface ContactUpdateOptions {
  contact_data?: {
    first_name?: string;
    last_name?: string;
    title?: string;
    job_title?: string;
    notes?: string;
    linkedin_url?: string;
    [key: string]: any;
  };

  // Email operations
  add_emails?: Array<{
    address: string;
    type?: string;
    is_primary?: boolean;
    is_verified?: boolean;
  }>;
  remove_emails?: string[]; // Entity IDs to remove
  update_emails?: Array<{
    id: string;
    address?: string;
    type?: string;
    is_primary?: boolean;
  }>;

  // Phone operations
  add_phones?: Array<{
    number: string;
    type?: string;
    is_primary?: boolean;
    country_code?: string;
  }>;
  remove_phones?: string[]; // Entity IDs to remove
  update_phones?: Array<{
    id: string;
    number?: string;
    type?: string;
    is_primary?: boolean;
  }>;

  // Video account operations
  add_video_accounts?: Array<{
    platform: 'zoom' | 'teams' | 'google_meet' | 'webex' | 'other';
    account_id: string;
    personal_link?: string;
    display_name?: string;
    is_primary?: boolean;
    type?: 'personal' | 'work';
  }>;
  remove_video_accounts?: string[]; // Entity IDs to remove
  update_video_accounts?: Array<{
    id: string;
    personal_link?: string;
    display_name?: string;
    is_primary?: boolean;
    type?: 'personal' | 'work';
  }>;

  user_id?: string;
  /** Recorded on `field_update` observations (Story 40.2; default 'system'). */
  source?: FieldUpdateSource;
}

export interface ContactUpdateResult {
  contact: Entity;
  entities_added: Entity[];
  entities_removed: string[];
  entities_updated: string[];
  relations_added: Relation[];
  relations_removed: string[];
  warnings: string[];
}
