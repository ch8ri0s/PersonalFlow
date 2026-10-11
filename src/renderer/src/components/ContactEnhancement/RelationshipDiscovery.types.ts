// SPDX-License-Identifier: EUPL-1.2
/**
 * Type for a discovered relationship.
 *
 * Extracted to a leaf module so child components (e.g. RelationshipItem) can
 * import it without importing back into RelationshipDiscovery — which
 * previously formed a runtime import cycle.
 */
export interface Relationship {
  id: string;
  type:
    | 'colleague'
    | 'former_colleague'
    | 'manager'
    | 'report'
    | 'partner'
    | string;
  person: {
    id?: string;
    name: string;
    jobTitle?: string;
    company?: string;
  };
  confidence: number;
}
