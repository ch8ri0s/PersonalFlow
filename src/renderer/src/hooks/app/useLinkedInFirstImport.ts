// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useRef } from 'react';
import { linkedinEvents } from '../../ipc/clients';

export interface LinkedInImportedContact {
  name: string;
  company: string;
  title: string;
}

export interface UseLinkedInFirstImportReturn {
  firstContact: LinkedInImportedContact | null;
  isWaiting: boolean;
  hasImported: boolean;
}

/**
 * Hook to listen for the first LinkedIn contact imported via the Chrome extension.
 * Registers an IPC listener on `linkedin:contact-imported` and extracts contact info.
 */
export function useLinkedInFirstImport(): UseLinkedInFirstImportReturn {
  const [firstContact, setFirstContact] =
    useState<LinkedInImportedContact | null>(null);
  const [hasImported, setHasImported] = useState(false);
  const mountedRef = useRef(true);
  const hasImportedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;

    const handleImport = (data: any) => {
      if (!mountedRef.current || hasImportedRef.current) return;

      const contact = data?.contact;
      const name = contact
        ? [contact.properties?.first_name, contact.properties?.last_name]
            .filter(Boolean)
            .join(' ')
        : 'Unknown';
      const company = contact?.properties?.company || '';
      const title = contact?.properties?.job_title || '';

      setFirstContact({ name, company, title });
      setHasImported(true);
      hasImportedRef.current = true;
    };

    const unsubscribe = linkedinEvents.on('contact-imported', handleImport);

    return () => {
      mountedRef.current = false;
      unsubscribe();
    };
  }, []);

  return { firstContact, isWaiting: !hasImported, hasImported };
}
