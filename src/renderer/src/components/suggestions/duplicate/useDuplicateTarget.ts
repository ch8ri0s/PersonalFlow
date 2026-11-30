// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.2 — the existing contact a proposal is flagged as a possible
 * duplicate of, resolved at render time from its id (the payload never
 * stores the name). A contact that no longer exists reads as `missing`.
 */
import { useEffect, useState } from 'react';
import { contactClient } from '../../../ipc/clients';

export interface DuplicateTarget {
  id: string;
  name: string;
  emails: string[];
  /** Name of the contact's current employer, or null. */
  currentCompany: string | null;
}

export type DuplicateTargetState =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'found'; target: DuplicateTarget };

interface DetailData {
  contact?: {
    firstName?: string;
    lastName?: string;
    displayName?: string;
    emails?: Array<{ email?: string }>;
  };
  employment?: Array<{ companyName?: string; isCurrent?: boolean }>;
}

export function toDuplicateTarget(
  id: string,
  data: DetailData
): DuplicateTarget | null {
  const contact = data.contact;
  if (!contact) return null;
  const name =
    [contact.firstName, contact.lastName].filter(Boolean).join(' ').trim() ||
    contact.displayName ||
    '';
  const current = (data.employment ?? []).find((e) => e.isCurrent);
  return {
    id,
    name,
    emails: (contact.emails ?? [])
      .map((e) => e.email)
      .filter((e): e is string => typeof e === 'string' && e !== ''),
    currentCompany: current?.companyName || null,
  };
}

export function useDuplicateTarget(id: string | null): DuplicateTargetState {
  const [state, setState] = useState<DuplicateTargetState>({
    status: 'loading',
  });

  useEffect(() => {
    if (!id) return undefined;
    let cancelled = false;
    setState({ status: 'loading' });
    contactClient
      .getDetail({ id, includeEmployment: true })
      .then((result) => {
        if (cancelled) return;
        const target =
          result.success && result.data
            ? toDuplicateTarget(id, result.data as DetailData)
            : null;
        setState(target ? { status: 'found', target } : { status: 'missing' });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'missing' });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return state;
}
