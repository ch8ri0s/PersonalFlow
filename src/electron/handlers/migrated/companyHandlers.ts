// SPDX-License-Identifier: EUPL-1.2
/**
 * Company IPC Handlers — registration entry point.
 *
 * Phase 2.2a split — the original 689-LOC monolith is now a thin
 * fan-out function. The five concern-specific handler modules live in
 * `./company/` and follow the same `<domain><Concern>Handlers.ts`
 * pattern as the contact/ subtree.
 *
 * Channel ownership:
 *   - company:search                  → companySearchHandlers
 *   - company:autoTagContacts         → companyTaggingHandlers
 *   - company:bulkEnrichment          → companyEnrichmentHandlers
 *   - company:getContacts             → companyContactsHandlers
 *   - company:deleteOrphans           → companyMaintenanceHandlers
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { CompanyHandlerServices } from './company-services.types';
import { logger } from '../../../utils/logger';
import { registerCompanySearchHandlers } from './company/companySearchHandlers';
import { registerCompanyTaggingHandlers } from './company/companyTaggingHandlers';
import { registerCompanyEnrichmentHandlers } from './company/companyEnrichmentHandlers';
import { registerCompanyContactsHandlers } from './company/companyContactsHandlers';
import { registerCompanyMaintenanceHandlers } from './company/companyMaintenanceHandlers';

export function registerCompanyHandlers(
  factory: IPCHandlerFactory,
  services: CompanyHandlerServices
): void {
  registerCompanySearchHandlers(factory, services);
  registerCompanyTaggingHandlers(factory, services);
  registerCompanyEnrichmentHandlers(factory, services);
  registerCompanyContactsHandlers(factory, services);
  registerCompanyMaintenanceHandlers(factory, services);
  logger.info('✅ Company handlers registered with factory pattern');
}
