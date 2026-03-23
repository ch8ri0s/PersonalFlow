// SPDX-License-Identifier: EUPL-1.2
// Export the main component
export {
  VirtualizedCompaniesTable,
  default,
} from './VirtualizedCompaniesTable';

// Export hooks for external use
export { useCompaniesTableActions } from './hooks/useCompaniesTableActions';
export { useCompaniesTableAnalytics } from './hooks/useCompaniesTableAnalytics';

// Export types
export type { Company } from './hooks/useCompaniesTableActions';
