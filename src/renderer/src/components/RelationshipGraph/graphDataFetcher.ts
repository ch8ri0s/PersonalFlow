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

  const contactEntities =
    contactsResult.data?.entities || contactsResult.data || [];
  const companyEntities =
    companiesResult.data?.entities || companiesResult.data || [];
  const tagEntities = tagsResult.data?.entities || tagsResult.data || [];

  const annotatedContacts = (
    Array.isArray(contactEntities) ? contactEntities : []
  ).map((e: any) => ({ ...e, _graphType: 'Contact' }));
  const annotatedCompanies = (
    Array.isArray(companyEntities) ? companyEntities : []
  ).map((e: any) => ({ ...e, _graphType: 'Company' }));
  const annotatedTags = (Array.isArray(tagEntities) ? tagEntities : []).map(
    (e: any) => ({ ...e, _graphType: 'Tag' })
  );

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

  // Build entity lookup so we can match relation endpoints
  const entityMap = new Map<string, any>();
  for (const arr of [annotatedContacts, annotatedCompanies, annotatedTags]) {
    for (const e of arr) entityMap.set(e.id, e);
  }

  // Single pass: filter relations to existing endpoints AND
  // collect connected contact IDs for prioritised capping.
  const connectedContactIds = new Set<string>();
  const allRelations: any[] = [];
  for (const r of allRelationsRaw) {
    if (!entityMap.has(r.fromEntityId) || !entityMap.has(r.toEntityId))
      continue;
    allRelations.push(r);
    if (entityMap.get(r.fromEntityId)?._graphType === 'Contact')
      connectedContactIds.add(r.fromEntityId);
    if (entityMap.get(r.toEntityId)?._graphType === 'Contact')
      connectedContactIds.add(r.toEntityId);
  }

  // Cap contacts: connected ones first, then fill with unconnected
  let cappedContacts: any[];
  if (annotatedContacts.length <= MAX_GRAPH_CONTACTS) {
    cappedContacts = annotatedContacts;
  } else {
    const connected = annotatedContacts.filter((c: any) =>
      connectedContactIds.has(c.id)
    );
    const unconnected = annotatedContacts.filter(
      (c: any) => !connectedContactIds.has(c.id)
    );
    cappedContacts = [
      ...connected,
      ...unconnected.slice(0, MAX_GRAPH_CONTACTS - connected.length),
    ];
  }

  // Rebuild loaded-entity set after capping
  const loadedEntityIds = new Set<string>();
  for (const arr of [cappedContacts, annotatedCompanies, annotatedTags]) {
    for (const e of arr) loadedEntityIds.add(e.id);
  }

  // Re-filter relations against the capped set
  const allRelationsCapped = allRelations.filter(
    (r: any) =>
      loadedEntityIds.has(r.fromEntityId) && loadedEntityIds.has(r.toEntityId)
  );

  // Build O(1) lookup set for existing tagged_with relations
  const existingTagRelKeys = new Set<string>();
  allRelationsCapped.forEach((r: any) => {
    if (r.relationType === 'tagged_with') {
      existingTagRelKeys.add(`${r.fromEntityId}:${r.toEntityId}`);
    }
  });

  // Synthesize tag nodes and tagged_with edges from contact properties.tags
  const syntheticTagMap = new Map<string, string>();
  const syntheticTagEntities: any[] = [];
  const syntheticTagRelations: any[] = [];

  const existingTagIdMap = new Map<string, string>();
  annotatedTags.forEach((t: any) => {
    const name = (t.name || t.properties?.name || '').toLowerCase();
    if (name) existingTagIdMap.set(name, t.id);
  });

  cappedContacts.forEach((contact: any) => {
    const rawTags = contact.properties?.tags || contact.tags || [];
    const tags: string[] = Array.isArray(rawTags) ? rawTags : [];
    tags.forEach((tagName: string) => {
      if (!tagName) return;
      const tagKey = tagName.toLowerCase();

      let tagId = existingTagIdMap.get(tagKey);
      if (!tagId) {
        tagId = syntheticTagMap.get(tagKey);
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
      }

      if (!existingTagRelKeys.has(`${contact.id}:${tagId}`)) {
        syntheticTagRelations.push({
          fromEntityId: contact.id,
          toEntityId: tagId,
          relationType: 'tagged_with',
          properties: {},
        });
      }
    });
  });

  const allEntities = [
    ...cappedContacts,
    ...annotatedCompanies,
    ...annotatedTags,
    ...syntheticTagEntities,
  ];
  const combinedRelations = [...allRelationsCapped, ...syntheticTagRelations];

  const nodes: GraphNode[] = allEntities.map((entity: any) => {
    const entityType =
      entity._graphType || entity.type || entity.entityType || 'Unknown';
    let entityName: string;
    if (entityType === 'Contact') {
      const first = entity.firstName || entity.properties?.first_name || '';
      const last = entity.lastName || entity.properties?.last_name || '';
      entityName =
        entity.displayName ||
        `${first} ${last}`.trim() ||
        entity.name ||
        `Contact ${entity.id.slice(0, 8)}`;
    } else {
      entityName = entity.name || `${entityType} ${entity.id.slice(0, 8)}`;
    }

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
  });

  const edges: GraphEdge[] = combinedRelations.map((rel: any) => {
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
  });

  return { nodes, edges };
}
