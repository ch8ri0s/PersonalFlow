import { ContactOrchestratorService } from './contact/ContactOrchestratorService';
import { DatabaseService } from '../types/services';

/**
 * ContactService - Refactored with Decomposed Modules
 *
 * Main service that extends ContactOrchestratorService for
 * maintainability while preserving backward compatibility.
 *
 * This refactored version delegates all operations to the orchestrator
 * which coordinates specialized service modules:
 * - ContactCoreService: CRUD operations
 * - ContactQueryService: Advanced querying
 * - ContactOperationsService: Bulk operations
 * - Existing specialized services for tags, methods, AI, etc.
 */
export class ContactService extends ContactOrchestratorService {
  constructor(db: DatabaseService) {
    super(db);
  }

  // All methods are now delegated to the parent ContactOrchestratorService
  // This class exists purely for backward compatibility and registration purposes
}

export default ContactService;