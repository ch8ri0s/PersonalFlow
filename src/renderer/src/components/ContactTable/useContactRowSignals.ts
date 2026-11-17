// SPDX-License-Identifier: EUPL-1.2
/**
 * Per-row signals the contacts table loads for the visible page, by id:
 * Story 11.2's stored relationship scores and Story 72.1's Sensitive set
 * (lock beside the name). Bundled in one hook so `VirtualizedContactTable`
 * passes them through without growing.
 */
import type { Contact } from '../../types/contacts';
import type { RelationshipStrength } from '../../ipc/operations/strengthOperations';
import { useStrengthMap } from '../../hooks/domain/useRelationshipStrength';
import { useSensitiveIds } from '../../hooks/domain/useSensitiveIds';

export interface ContactRowSignals {
  strengthByContactId: ReadonlyMap<string, RelationshipStrength>;
  sensitiveIds: ReadonlySet<string>;
}

export function useContactRowSignals(
  contacts: readonly Contact[]
): ContactRowSignals {
  const ids = contacts.map((c) => c.id);
  return {
    strengthByContactId: useStrengthMap(ids),
    sensitiveIds: useSensitiveIds(ids, 'contact'),
  };
}
