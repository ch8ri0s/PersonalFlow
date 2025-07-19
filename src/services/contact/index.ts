// Export main ContactService
export { ContactService } from '../ContactService';
export { ContactService as default } from '../ContactService';

// Export sub-services for direct use if needed
export { ContactValidationService } from './ContactValidationService';
export { ContactMethodService } from './ContactMethodService';
export { ContactSearchService } from './ContactSearchService';
export { ContactTagService } from './ContactTagService';
export { ContactExportService } from './ContactExportService';

// Export types
export type ContactMethodType = 'email' | 'phone' | 'meeting' | 'address' | 'social';