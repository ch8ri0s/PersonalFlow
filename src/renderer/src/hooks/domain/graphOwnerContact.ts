// SPDX-License-Identifier: EUPL-1.2
/**
 * graphOwnerContact — find the Contact that owns an Email or Phone node
 * (DW-244).
 *
 * Email and Phone have no Classic page of their own: "Open in Classic" lands
 * on the owning contact. Their id is NOT a contact id, so routing
 * `/contacts/<emailId>` opens a page for an entity that is not a contact. The
 * owner is the source of the node's `has_email` / `has_phone` in-edge
 * (`relationType` carries the backend's snake_case `relation_type`).
 *
 * Structural graph type so `hooks/domain` keeps no graphology import here and
 * the helper is testable against a plain fake.
 */

/**
 * Identifier entity type (lower-cased) → the relation its owning contact
 * holds on it. Keyed lower-case because callers disagree on casing: graph
 * nodes say `Email`, the overlay lower-cases the type it resolved.
 */
const OWNER_RELATION_BY_TYPE: ReadonlyMap<string, string> = new Map([
  ['email', 'has_email'],
  ['phone', 'has_phone'],
]);

/** The ownership relation for an identifier type (any casing), or `null`. */
export function ownerRelationFor(entityType: string): string | null {
  return OWNER_RELATION_BY_TYPE.get(entityType.toLowerCase()) ?? null;
}

/** Is `entityType` (any casing) an identifier owned by a contact? */
export function isOwnedIdentifierType(entityType: string): boolean {
  return OWNER_RELATION_BY_TYPE.has(entityType.toLowerCase());
}

const OWNER_RELATION_TYPES = new Set(OWNER_RELATION_BY_TYPE.values());

/** The graphology subset the lookup walks. */
export interface OwnerLookupGraph {
  hasNode: (nodeId: string) => boolean;
  forEachInEdge: (
    nodeId: string,
    callback: (
      edge: string,
      attributes: Record<string, unknown>,
      source: string
    ) => void
  ) => void;
}

/**
 * The id of the contact owning `nodeId` through a `has_email` / `has_phone`
 * in-edge, or `null` when the node is unknown or has no owner in the graph.
 */
export function resolveOwnerContactId(
  graph: OwnerLookupGraph,
  nodeId: string
): string | null {
  if (!graph.hasNode(nodeId)) return null;
  let owner: string | null = null;
  graph.forEachInEdge(nodeId, (_edge, attributes, source) => {
    if (owner !== null) return;
    const relationType = attributes.relationType;
    if (
      typeof relationType === 'string' &&
      OWNER_RELATION_TYPES.has(relationType)
    ) {
      owner = source;
    }
  });
  return owner;
}
