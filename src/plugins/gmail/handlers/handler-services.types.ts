// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Narrow service interface for Gmail handler factory functions.
 *
 * Replaces the previous `Services` (30+ field aggregate from
 * src/types/serviceManager.ts) used via `as unknown as Services` casts in
 * src/plugins/gmail/index.ts. The narrow interface contains only the fields
 * the Gmail handlers actually consume, so missing-field bugs are caught at
 * compile time instead of failing at runtime.
 *
 * If you add a field, update both this interface AND the
 * buildServicesAdapter() in src/plugins/gmail/index.ts so they stay in sync.
 */

import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { AISuggestionRepository } from '../../../repositories/AISuggestionRepository';
import type { ActivityRegistryService } from '../../../services/kg/orchestration/ActivityRegistryService';
import type { SecureStorage } from '../../core/types';
import type { GraphChangePort } from '../../../services/kg/graphChange/GraphChangePort';
import type { GmailConsentGate } from '../services/gmailConsentGate';

/**
 * Each `any | null` field below preserves the legacy `Services` shape so this
 * refactor stays focused on its goal — removing the `as unknown as Services`
 * cast and shrinking the dependency contract from 30+ aggregate fields to the
 * 7 the handlers actually use. Tightening individual field types is a separate
 * concern that surfaces pre-existing bugs (notably: `ServiceResult<T>` is not
 * a discriminated union so `result.data` stays `T | undefined` even when
 * `result.success === true`, and a few handlers haven't been updated to guard
 * for that). Those are tracked separately.
 */
export interface GmailHandlerServices {
  /** Gmail OAuth + integration entity manager. */
  gmailService: any;
  /** Gmail scan orchestrator (used by suggestion + datasource handlers). */
  gmailScanService: any;
  /** Knowledge-graph entity service — needed for Integration entity CRUD. */
  kgEntityService: any;
  /** Knowledge-graph relationship service — needed by data handlers. */
  kgRelationshipService: any;
  /** AI suggestion repo — used by scan handlers to persist suggestions. */
  suggestionRepository: AISuggestionRepository | null;
  /** Activity centre registry — optional; null disables activity tracking. */
  activityRegistryService: ActivityRegistryService | null;
  /** Raw DB access — used by skip-cache and scan suggestion lookups. */
  db: IDatabaseAccess | null;
  /**
   * The host's graph-change port (`PluginContext.graphChangePort`, AD-28):
   * a suggestion dismissed from the Gmail flow announces itself through it.
   * Optional so narrow test bags keep compiling (no-op when absent).
   */
  graphChangePort?: GraphChangePort | null;
  /** Secure storage for OAuth tokens and sensitive credentials. */
  secureStorage: SecureStorage;
  /**
   * Story 62.3 — the composed `gmail` consent gate, gating `gmail:startOAuth`
   * in the MAIN process so every renderer call site is covered rather than
   * each one individually.
   *
   * The SAME instance `GmailService` holds: the gate memoises nothing, so
   * sharing it costs nothing and keeps one interlock for both enforcement
   * points. Required here as well as by `GmailService` so incomplete handler
   * composition fails during construction instead of authorizing OAuth.
   */
  consentGate: GmailConsentGate;
}
