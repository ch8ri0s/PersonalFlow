// SPDX-License-Identifier: EUPL-1.2
/**
 * CompanyModal Component Barrel Export
 * Story 1.5: Create Company Entity
 */

export { CompanyModal } from './CompanyModal';
export type { CompanyModalProps, CreatedCompany } from './CompanyModal';

export { CompanyForm } from './CompanyForm';
export { DuplicateWarning } from './DuplicateWarning';

export { useCompanyForm } from './useCompanyForm';

export {
  companyFormSchema,
  INDUSTRY_OPTIONS,
  defaultCompanyFormValues,
} from './companyFormSchema';
export type { CompanyFormData } from './companyFormSchema';
