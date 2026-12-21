// SPDX-License-Identifier: EUPL-1.2
export { ContactListService } from './ContactListService';
export { ContactHydrationService } from './ContactHydrationService';
export { ContactDetailReadService } from './ContactDetailReadService';
export type {
  HydratedEmail,
  HydratedPhone,
  ContactRelationsMap,
  HydrationOptions,
} from './ContactHydrationService';
export type {
  ContactListOptions,
  ContactListResult,
  ContactListItem,
  ContactListStats,
} from '../../../types/kg';
