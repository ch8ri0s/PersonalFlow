// SPDX-License-Identifier: EUPL-1.2
/**
 * Component exports for PersonalFlow CRM
 */

// Export main layout components
export { default as Header } from './Header';
export { Sidebar } from './sidebar';

// Export contact-related components
export { default as ContactList } from './ContactList';
export { ContactModal } from './ContactModal';

// Export company-related components
export {
  default as CompaniesTable,
  VirtualizedCompaniesTable,
} from './CompaniesTable';
export { CompanyFilterDropdown } from './CompanyFilterDropdown';

// Export system components
export { AboutModal } from './AboutModal';
export { UpdateNotification } from './UpdateNotification';

// Export AI-powered intelligence components
export {
  RelationshipMapComponent,
  RelationshipTimelineComponent,
  InfluenceScoreWidget,
  ConnectionRecommendationsPanel,
  DeduplicationReviewPanel,
  TagRecommendationPanel,
  NetworkHealthDashboard,
} from './intelligence';

// Export integrated intelligence dashboard
export { default as IntelligenceDashboard } from './intelligence/IntelligenceDashboard';
