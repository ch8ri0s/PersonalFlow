// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.3 — keep "I know them" through a merge. The duplicate's current
 * User → duplicate `knows` marker is re-pointed by the generic relation
 * transfer, except when the survivor holds an ENDED marker: the transfer then
 * keeps the ended row (Story 95.2) and drops the source edge, so the merged
 * contact would lose the mark. The marker, unlike a relation between two
 * contacts, may be reopened, so the survivor's ended marker is reopened.
 */
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { KnownPersonallyState } from '../../RelationshipService.types';

interface KnownPersonallyPort {
  getKnownPersonally?(
    contactId: string
  ): Promise<ServiceResult<KnownPersonallyState>>;
  setKnownPersonally?(
    contactId: string,
    known: boolean,
    asOfDate: string
  ): Promise<ServiceResult<KnownPersonallyState>>;
}

/** Whether the contact is marked; false when the port cannot tell. */
export async function isKnownPersonally(
  relationshipService: KnownPersonallyPort,
  contactId: string
): Promise<boolean> {
  if (typeof relationshipService.getKnownPersonally !== 'function') {
    return false;
  }
  const result = await relationshipService.getKnownPersonally(contactId);
  return result.success && result.data?.known_personally === true;
}

/**
 * After the transfer: when the duplicate was marked, make sure the survivor
 * is (reopening its ended marker if that is what the transfer kept). Throws
 * on failure so the merge rolls back rather than dropping the mark.
 */
export async function keepKnownPersonallyOnSurvivor(
  relationshipService: KnownPersonallyPort,
  survivorId: string,
  duplicateWasKnown: boolean
): Promise<void> {
  if (!duplicateWasKnown) return;
  if (typeof relationshipService.setKnownPersonally !== 'function') return;
  if (await isKnownPersonally(relationshipService, survivorId)) return;
  // `asOfDate` only dates an "off"; switching on does not read it.
  const result = await relationshipService.setKnownPersonally(
    survivorId,
    true,
    new Date().toISOString().slice(0, 10)
  );
  if (!result.success) {
    throw new Error(
      `Failed to keep "I know them" on merge survivor: ${result.error ?? 'unknown error'}`
    );
  }
}
