import { ContactCoreService } from './contact/ContactCoreService';
import { DatabaseService } from '../types/services';

/**
 * ContactService - Simplified Direct Service
 *
 * Main service that extends ContactCoreService for
 * maintainability while preserving backward compatibility.
 *
 * This simplified version directly extends core service
 * without unnecessary orchestration layers.
 */
export class ContactService extends ContactCoreService {
  constructor(db: DatabaseService) {
    super(db);
  }

  // All methods are now delegated to the parent ContactCoreService
  // This class exists purely for backward compatibility and registration purposes
}

export default ContactService;