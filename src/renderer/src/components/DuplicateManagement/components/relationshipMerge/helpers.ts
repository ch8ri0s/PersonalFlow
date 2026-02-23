// SPDX-License-Identifier: EUPL-1.2
import type { RelationshipHandling } from '../../../../../../contracts/dedup/merge-operations.contract';
import type { RelationshipCounts } from './types';

interface RelationshipEntityCounts {
  emails: number;
  phones: number;
  companies: number;
}

export const getRelationshipCount = (
  key: keyof RelationshipHandling,
  primaryEntityRelationships?: RelationshipEntityCounts,
  duplicateEntityRelationships?: RelationshipEntityCounts
): RelationshipCounts => {
  const primaryCounts = primaryEntityRelationships || {
    emails: 0,
    phones: 0,
    companies: 0,
  };
  const duplicateCounts = duplicateEntityRelationships || {
    emails: 0,
    phones: 0,
    companies: 0,
  };

  return {
    primary: primaryCounts[key as keyof RelationshipEntityCounts] || 0,
    duplicate: duplicateCounts[key as keyof RelationshipEntityCounts] || 0,
  };
};
