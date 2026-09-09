// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure mappers for Contact Intelligence duplicate scan results.
 * Extracted so useDuplicateDetection stays under the function-size ratchet.
 */
import type { DuplicateContact } from '../types/contactIntelligenceTypes';

interface WireMember {
  entity_id?: string;
  is_representative?: boolean;
  field_scores?: Record<string, unknown>;
  entity?: {
    properties?: {
      first_name?: string;
      last_name?: string;
      name?: string;
      email?: string;
      company?: string;
    };
  };
}

interface WireGroup {
  confidence_score?: number;
  members?: WireMember[];
}

function memberDisplayName(member: WireMember): string {
  const props = member.entity?.properties;
  if (props?.first_name && props?.last_name) {
    return `${props.first_name} ${props.last_name}`;
  }
  return props?.name || 'Unknown';
}

function groupToDuplicateContacts(group: WireGroup): DuplicateContact[] {
  if (!group.members || group.members.length < 2) return [];

  const representative = group.members.find((m) => m.is_representative);
  const otherMembers = group.members.filter((m) => !m.is_representative);

  return otherMembers.map((member) => ({
    id: member.entity_id ?? '',
    name: memberDisplayName(member),
    email: member.entity?.properties?.email || '',
    company: member.entity?.properties?.company || '',
    confidence: group.confidence_score ?? 0,
    conflictFields: Object.keys(member.field_scores || {}),
    mergePreview: {
      primaryContact: representative?.entity,
      duplicateContact: member.entity,
      suggestedMerge: representative?.entity,
    },
  }));
}

/**
 * Map wire-format duplicate_groups (snake_case) to panel DuplicateContact[].
 */
export function mapDuplicateGroupsToContacts(
  groups: WireGroup[] | undefined
): DuplicateContact[] {
  if (!groups?.length) return [];
  return groups.flatMap(groupToDuplicateContacts);
}

export function averageDuplicateConfidence(
  duplicates: DuplicateContact[]
): number {
  if (duplicates.length === 0) return 0;
  return (
    duplicates.reduce((sum, d) => sum + d.confidence, 0) / duplicates.length
  );
}

export interface DuplicateDetectionStats {
  total: number;
  averageConfidence: number;
  highConfidence: number;
  mediumConfidence: number;
  lowConfidence: number;
}

/** Confidence bands: high ≥ 0.8, medium 0.6–0.8, low < 0.6. */
export function computeDuplicateStats(
  duplicates: DuplicateContact[]
): DuplicateDetectionStats {
  if (duplicates.length === 0) {
    return {
      total: 0,
      averageConfidence: 0,
      highConfidence: 0,
      mediumConfidence: 0,
      lowConfidence: 0,
    };
  }

  return {
    total: duplicates.length,
    averageConfidence:
      Math.round(averageDuplicateConfidence(duplicates) * 100) / 100,
    highConfidence: duplicates.filter((d) => d.confidence >= 0.8).length,
    mediumConfidence: duplicates.filter(
      (d) => d.confidence >= 0.6 && d.confidence < 0.8
    ).length,
    lowConfidence: duplicates.filter((d) => d.confidence < 0.6).length,
  };
}
