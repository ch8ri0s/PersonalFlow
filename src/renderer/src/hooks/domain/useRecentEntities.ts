// SPDX-License-Identifier: EUPL-1.2
/**
 * useRecentEntities Hook
 *
 * Fetches and merges the most recently modified contacts and companies
 * into a unified list sorted by modification time.
 */

import { useMemo } from 'react';
import { useUnifiedData } from './useUnifiedData';
import type { Contact } from '../../types/domain/contact';
import type { Company } from '../../types/domain/company';

/**
 * Normalized entity type for display in recent lists
 */
export interface RecentEntity {
  id: string;
  name: string;
  type: 'Contact' | 'Company';
  updatedAt: string;
}

/**
 * Result type for useRecentEntities hook
 */
export interface UseRecentEntitiesResult {
  entities: RecentEntity[];
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  totalContacts: number;
  totalCompanies: number;
}

/**
 * Transform a contact to a RecentEntity
 */
export function contactToRecentEntity(contact: Contact): RecentEntity {
  const name =
    `${contact.firstName || ''} ${contact.lastName || ''}`.trim() ||
    contact.displayName ||
    'Unknown';

  return {
    id: contact.id,
    name,
    type: 'Contact',
    updatedAt:
      contact.updatedAt || contact.createdAt || new Date().toISOString(),
  };
}

/**
 * Transform a company to a RecentEntity
 */
export function companyToRecentEntity(company: Company): RecentEntity {
  return {
    id: company.id,
    name: company.name || 'Unknown Company',
    type: 'Company',
    updatedAt:
      company.updatedAt || company.createdAt || new Date().toISOString(),
  };
}

/**
 * Merge and sort entities by updatedAt descending
 */
export function mergeAndSortEntities(
  contacts: RecentEntity[],
  companies: RecentEntity[],
  limit: number
): RecentEntity[] {
  return [...contacts, ...companies]
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    )
    .slice(0, limit);
}

/**
 * Hook to fetch the most recently modified entities (contacts and companies)
 *
 * @param limit - Maximum number of entities to return (default: 10)
 * @returns Object containing entities array, loading state, and error
 */
export function useRecentEntities(limit: number = 10): UseRecentEntitiesResult {
  // Fetch recent contacts sorted by updated_at desc
  const {
    data: contacts,
    loading: contactsLoading,
    error: contactsError,
    refetch: refetchContacts,
    meta: contactsMeta,
  } = useUnifiedData<Contact[]>({
    entityType: 'contact',
    operation: 'get',
    sort: [{ field: 'updated_at', direction: 'desc' }],
    limit,
  });

  // Fetch recent companies sorted by updated_at desc
  const {
    data: companies,
    loading: companiesLoading,
    error: companiesError,
    refetch: refetchCompanies,
    meta: companiesMeta,
  } = useUnifiedData<Company[]>({
    entityType: 'company',
    operation: 'get',
    sort: [{ field: 'updated_at', direction: 'desc' }],
    limit,
  });

  // Merge and sort entities
  const recentEntities = useMemo<RecentEntity[]>(() => {
    const contactEntities: RecentEntity[] = (contacts || []).map(
      contactToRecentEntity
    );

    const companyEntities: RecentEntity[] = (companies || []).map(
      companyToRecentEntity
    );

    return mergeAndSortEntities(contactEntities, companyEntities, limit);
  }, [contacts, companies, limit]);

  // Combined refetch function
  const refetch = async (): Promise<void> => {
    await Promise.all([refetchContacts(), refetchCompanies()]);
  };

  return {
    entities: recentEntities,
    loading: contactsLoading || companiesLoading,
    error: contactsError || companiesError,
    refetch,
    totalContacts: contactsMeta?.total ?? contacts?.length ?? 0,
    totalCompanies: companiesMeta?.total ?? companies?.length ?? 0,
  };
}
