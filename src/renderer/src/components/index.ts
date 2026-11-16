// SPDX-License-Identifier: EUPL-1.2
/**
 * Component exports for PersonalFlow CRM
 */

// Export main layout components
export { default as Header } from './Header';
export { SidebarFrame } from './sidebar/SidebarFrame';

// Export contact-related components
export { ContactModal } from './ContactModal';

// Export company-related components
export {
  default as CompaniesTable,
  VirtualizedCompaniesTable,
} from './CompaniesTable';
export { CompanyFilterDropdown } from './CompanyFilterDropdown';

// Export system components
export { UpdateNotification } from './UpdateNotification';
