// SPDX-License-Identifier: EUPL-1.2
/**
 * Graph Data Fetcher
 *
 * Pure utility that loads all entities + relations from the Knowledge Graph
 * and transforms them into graph-ready node/edge arrays for the "show all"
 * view.  No React hooks — safe to call from any context.
 */

import { entityDirectClient, relationDirectClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';
import {
  transformRelationType,
  formatRelationLabel,
} from '../../utils/relationshipTransformers';
import type { GraphNode, GraphEdge } from './types';

/** Maximum number of contacts rendered in the "show all" graph view. */
export const MAX_GRAPH_CONTACTS = 200;

/** Return type shared by the fetcher and consumed by the hook. */
export interface FetchedGraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/**
 * Unwrap a getByType result into a plain entity array (handles both
 * `{entities}` and bare-array payload shapes).
 */
function unwrapEntities(result: any): any[] {
  const list = result.data?.entities || result.data || [];
  return Array.isArray(list) ? list : [];
}

/** Index entities by id across the given arrays. */
function buildEntityMap(arrays: any[][]): Map<string, any> {
  const entityMap = new Map<string, any>();
  for (const arr of arrays) {
    for (const e of arr) entityMap.set(e.id, e);
  }
  return entityMap;
}

/** Collect the id set across the given entity arrays. */
function buildIdSet(arrays: any[][]): Set<string> {
  const ids = new Set<string>();
  for (const arr of arrays) {
    for (const e of arr) ids.add(e.id);
  }
  return ids;
}

/**
 * Single pass: filter relations to existing endpoints AND collect connected
 * contact IDs for prioritised capping.
 */
function collectRelations(
  raw: any[],
  entityMap: Map<string, any>
): { allRelations: any[]; connectedContactIds: Set<string> } {
  const connectedContactIds = new Set<string>();
  const allRelations: any[] = [];
  for (const r of raw) {
    if (!entityMap.has(r.fromEntityId) || !entityMap.has(r.toEntityId))
      continue;
    allRelations.push(r);
    if (entityMap.get(r.fromEntityId)?._graphType === 'Contact')
      connectedContactIds.add(r.fromEntityId);
    if (entityMap.get(r.toEntityId)?._graphType === 'Contact')
      connectedContactIds.add(r.toEntityId);
  }
  return { allRelations, connectedContactIds };
}

/** Cap contacts: connected ones first, then fill with unconnected. */
function capContacts(contacts: any[], connectedContactIds: Set<string>): any[] {
  if (contacts.length <= MAX_GRAPH_CONTACTS) {
    return contacts;
  }
  const connected = contacts.filter((c: any) => connectedContactIds.has(c.id));
  const unconnected = contacts.filter(
    (c: any) => !connectedContactIds.has(c.id)
  );
  return [
    ...connected,
    ...unconnected.slice(0, MAX_GRAPH_CONTACTS - connected.length),
  ];
}

/** Build O(1) lookup set for existing tagged_with relations. */
function buildExistingTagRelKeys(relations: any[]): Set<string> {
  const keys = new Set<string>();
  for (const r of relations) {
    if (r.relationType === 'tagged_with') {
      keys.add(`${r.fromEntityId}:${r.toEntityId}`);
    }
  }
  return keys;
}

/** Index existing Tag entities by lowercased name. */
function buildExistingTagIdMap(tags: any[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const t of tags) {
    const name = (t.name || t.properties?.name || '').toLowerCase();
    if (name) map.set(name, t.id);
  }
  return map;
}

/** Get-or-create the synthetic tag entity for a tag name, returning its id. */
function resolveSyntheticTagId(
  tagKey: string,
  tagName: string,
  syntheticTagMap: Map<string, string>,
  syntheticTagEntities: any[]
): string {
  let tagId = syntheticTagMap.get(tagKey);
  if (!tagId) {
    tagId = `tag-${tagKey.replace(/\s+/g, '-')}`;
    syntheticTagMap.set(tagKey, tagId);
    syntheticTagEntities.push({
      id: tagId,
      name: tagName,
      type: 'Tag',
      _graphType: 'Tag',
      properties: { name: tagName },
    });
  }
  return tagId;
}

/** Synthesize tag nodes and tagged_with edges from contact properties.tags. */
function synthesizeTagData(
  cappedContacts: any[],
  existingTagIdMap: Map<string, string>,
  existingTagRelKeys: Set<string>
): { syntheticTagEntities: any[]; syntheticTagRelations: any[] } {
  const syntheticTagMap = new Map<string, string>();
  const syntheticTagEntities: any[] = [];
  const syntheticTagRelations: any[] = [];

  for (const contact of cappedContacts) {
    const rawTags = contact.properties?.tags || contact.tags || [];
    const tags: string[] = Array.isArray(rawTags) ? rawTags : [];
    for (const tagName of tags) {
      if (!tagName) continue;
      const tagKey = tagName.toLowerCase();

      const tagId =
        existingTagIdMap.get(tagKey) ??
        resolveSyntheticTagId(
          tagKey,
          tagName,
          syntheticTagMap,
          syntheticTagEntities
        );

      if (!existingTagRelKeys.has(`${contact.id}:${tagId}`)) {
        syntheticTagRelations.push({
          fromEntityId: contact.id,
          toEntityId: tagId,
          relationType: 'tagged_with',
          properties: {},
        });
      }
    }
  }

  return { syntheticTagEntities, syntheticTagRelations };
}

/** Resolve the display name for a graph node. */
function resolveEntityName(entity: any, entityType: string): string {
  if (entityType === 'Contact') {
    const first = entity.firstName || entity.properties?.first_name || '';
    const last = entity.lastName || entity.properties?.last_name || '';
    return (
      entity.displayName ||
      `${first} ${last}`.trim() ||
      entity.name ||
      `Contact ${entity.id.slice(0, 8)}`
    );
  }
  return entity.name || `${entityType} ${entity.id.slice(0, 8)}`;
}

/** Transform an annotated entity into a graph-ready node. */
function toGraphNode(entity: any): GraphNode {
  const entityType =
    entity._graphType || entity.type || entity.entityType || 'Unknown';
  const entityName = resolveEntityName(entity, entityType);

  return {
    id: entity.id,
    label: entityName,
    type: entityType,
    data: {
      entity: {
        id: entity.id,
        type: entityType,
        name: entityName,
        properties: entity.properties || {},
      },
      metadata: {
        isCenter: false,
        depth: 0,
        confidence: entity.confidence || 1.0,
      },
    },
    size: 12,
  };
}

/** Transform a relation into a graph-ready edge. */
function toGraphEdge(rel: any): GraphEdge {
  const frontendRelationType = transformRelationType(rel.relationType);
  const employmentDetails =
    rel.relationType === 'works_at' || rel.relationType === 'employee_of'
      ? {
          jobTitle: rel.properties?.job_title || rel.properties?.role,
          isCurrent:
            rel.properties?.is_current !== false &&
            rel.properties?.is_current !== 0,
          startDate: rel.properties?.start_date,
          endDate: rel.properties?.end_date,
        }
      : undefined;

  return {
    id:
      rel.id ||
      `edge-${rel.fromEntityId}-${rel.toEntityId}-${rel.relationType}`,
    source: rel.fromEntityId,
    target: rel.toEntityId,
    label: formatRelationLabel(frontendRelationType),
    type: rel.relationType,
    data: {
      relation: {
        type: frontendRelationType,
        properties: rel.properties || {},
      },
      employmentDetails,
      isCurrent:
        rel.properties?.is_current !== false &&
        rel.properties?.is_current !== 0,
    },
    strength: rel.properties?.strength || 0.5,
  };
}

/**
 * Fetch and transform all entities + relations for the "show all" graph view.
 *
 * Loads every entity lightweight (no hydration overhead), caps contacts at
 * MAX_GRAPH_CONTACTS prioritising those with relationships, synthesises
 * missing tag edges from contact properties, and returns graph-ready data.
 */
export async function fetchShowAllGraphData(
  _filterByRelationType?: string[]
): Promise<FetchedGraphData> {
  logger.info('Fetching all entities for network view');

  const [contactsResult, companiesResult, tagsResult] = await Promise.all([
    entityDirectClient.getByType({ type: 'Contact', lightweight: true }),
    entityDirectClient.getByType({ type: 'Company', lightweight: true }),
    entityDirectClient.getByType({ type: 'Tag', lightweight: true }),
  ]);

  const annotatedContacts = unwrapEntities(contactsResult).map((e: any) => ({
    ...e,
    _graphType: 'Contact',
  }));
  const annotatedCompanies = unwrapEntities(companiesResult).map((e: any) => ({
    ...e,
    _graphType: 'Company',
  }));
  const annotatedTags = unwrapEntities(tagsResult).map((e: any) => ({
    ...e,
    _graphType: 'Tag',
  }));

  // Fetch only the relations touching entities we actually loaded, instead
  // of the entire relations table (KG-first schema: relations is the
  // largest table — emails/phones/works_at/tags all live there too).
  const knownEntityIds = [
    ...annotatedContacts.map((e: any) => e.id),
    ...annotatedCompanies.map((e: any) => e.id),
    ...annotatedTags.map((e: any) => e.id),
  ];

  const relationsResult = knownEntityIds.length
    ? await relationDirectClient.getGraphEdges({ entity_ids: knownEntityIds })
    : { success: true, data: [] };

  const relationsData = relationsResult.success
    ? relationsResult.data || []
    : [];
  const allRelationsRaw = Array.isArray(relationsData) ? relationsData : [];

  const entityMap = buildEntityMap([
    annotatedContacts,
    annotatedCompanies,
    annotatedTags,
  ]);

  const { allRelations, connectedContactIds } = collectRelations(
    allRelationsRaw,
    entityMap
  );

  const cappedContacts = capContacts(annotatedContacts, connectedContactIds);

  // Rebuild loaded-entity set after capping, then re-filter relations
  const loadedEntityIds = buildIdSet([
    cappedContacts,
    annotatedCompanies,
    annotatedTags,
  ]);
  const allRelationsCapped = allRelations.filter(
    (r: any) =>
      loadedEntityIds.has(r.fromEntityId) && loadedEntityIds.has(r.toEntityId)
  );

  const { syntheticTagEntities, syntheticTagRelations } = synthesizeTagData(
    cappedContacts,
    buildExistingTagIdMap(annotatedTags),
    buildExistingTagRelKeys(allRelationsCapped)
  );

  const allEntities = [
    ...cappedContacts,
    ...annotatedCompanies,
    ...annotatedTags,
    ...syntheticTagEntities,
  ];
  const combinedRelations = [...allRelationsCapped, ...syntheticTagRelations];

  return {
    nodes: allEntities.map(toGraphNode),
    edges: combinedRelations.map(toGraphEdge),
  };
}
