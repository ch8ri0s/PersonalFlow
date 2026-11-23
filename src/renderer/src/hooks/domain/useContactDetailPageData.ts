// SPDX-License-Identifier: EUPL-1.2
/**
 * Fetch + employment/company/last-interaction state for the contact
 * detail page. The page is a shell; this hook owns the getDetail cycle.
 */
import {
  useCallback,
  useEffect,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { contactClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';
import type { Contact } from '../../types/contacts';
import type { Company } from '../../types/entities';
import type { EmploymentData } from '../../components/Employment';
import type { LastInteraction } from './useLastInteraction';
import { useRecordChangeRefresh } from './useRecordChangeRefresh';

export interface EmploymentDataWithCompany extends EmploymentData {
  company?: Company;
}

export interface UseContactDetailPageDataResult {
  contact: Contact | null;
  setContact: Dispatch<SetStateAction<Contact | null>>;
  company: Company | null;
  employment: EmploymentDataWithCompany | null;
  employmentHistory: EmploymentData[];
  lastInteraction: LastInteraction | null;
  isLoading: boolean;
  error: Error | null;
  refetchContactDetails: () => Promise<void>;
}

export function useContactDetailPageData(
  contactId: string | undefined
): UseContactDetailPageDataResult {
  const [contact, setContact] = useState<Contact | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [employment, setEmployment] =
    useState<EmploymentDataWithCompany | null>(null);
  const [employmentHistory, setEmploymentHistory] = useState<EmploymentData[]>(
    []
  );
  const [lastInteraction, setLastInteraction] =
    useState<LastInteraction | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const refetchContactDetails = useCallback(async () => {
    if (!contactId) return;
    const response = await contactClient.getDetail({
      id: contactId,
      includeEmployment: true,
      includeLastInteraction: true,
    });
    if (!response.success || !response.data) {
      throw new Error('Contact not found');
    }
    const { contact: c, employment: emp, lastInteraction: li } = response.data;
    setContact(c);
    if (emp?.length) {
      setEmploymentHistory(emp as EmploymentData[]);
      const primary = emp[0] as EmploymentDataWithCompany;
      setEmployment(primary);
      if (primary.company) setCompany(primary.company as Company);
    } else {
      setEmploymentHistory([]);
      setEmployment(null);
      setCompany(null);
    }
    setLastInteraction((li as LastInteraction) || null);
  }, [contactId]);

  useEffect(() => {
    const fetchContactDetails = async () => {
      if (!contactId) return;
      try {
        setIsLoading(true);
        setError(null);
        await refetchContactDetails();
      } catch (err) {
        logger.error('Failed to fetch contact details:', { error: err });
        setError(err instanceof Error ? err : new Error('Unknown error'));
      } finally {
        setIsLoading(false);
      }
    };
    fetchContactDetails();
  }, [contactId, refetchContactDetails]);

  // A sync or a merge can rewrite the contact while its page is open.
  useRecordChangeRefresh('contact', contactId, () => {
    refetchContactDetails().catch((err) => {
      logger.warn('Live refresh of contact details failed', { error: err });
    });
  });

  return {
    contact,
    setContact,
    company,
    employment,
    employmentHistory,
    lastInteraction,
    isLoading,
    error,
    refetchContactDetails,
  };
}
