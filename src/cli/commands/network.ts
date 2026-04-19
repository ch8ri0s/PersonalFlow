// SPDX-License-Identifier: EUPL-1.2

import * as z from 'zod/v4';
import type { ServiceContainer } from '../../mcp/types';
import type { Mode, SuccessResponse, ErrorResponse } from '../lib/output';
import { successEnvelope, errorEnvelope, ErrorCode } from '../lib/output';

export const networkInputSchema = z.object({
  entity_id: z.string(),
  depth: z.coerce.number().int().min(1).max(3).optional().default(1),
  relation_type: z.string().optional(),
});

export type NetworkInput = z.infer<typeof networkInputSchema>;

interface Connection {
  entity_id: string;
  name: string;
  type: string;
  relation: string;
  depth: number;
}

interface ResolveOptions {
  services: ServiceContainer;
  relations: any[];
  sourceId: string;
  seenIds: Set<string>;
  depth: number;
  relationTypeFilter?: string;
}

function getOtherId(rel: any, sourceId: string): string {
  return rel.from_entity_id === sourceId
    ? rel.to_entity_id
    : rel.from_entity_id;
}

function entityName(entity: any): string {
  const props = entity.properties || {};
  return (
    [props.first_name, props.last_name].filter(Boolean).join(' ') ||
    props.name ||
    ''
  );
}

async function resolveConnections(
  options: ResolveOptions
): Promise<Connection[]> {
  const { services, relations, sourceId, seenIds, depth, relationTypeFilter } =
    options;

  const filtered = relationTypeFilter
    ? relations.filter((r: any) => r.relation_type === relationTypeFilter)
    : relations;

  const entries: { rel: any; otherId: string }[] = [];
  for (const rel of filtered) {
    const otherId = getOtherId(rel, sourceId);
    if (seenIds.has(otherId)) continue;
    seenIds.add(otherId);
    entries.push({ rel, otherId });
  }

  const connections: Connection[] = [];
  for (const entry of entries) {
    try {
      const res = await (services.entityService as any).getEntity(
        entry.otherId
      );
      if (res.success && res.data) {
        connections.push({
          entity_id: entry.otherId,
          name: entityName(res.data),
          type: res.data.entity_type || 'unknown',
          relation: entry.rel.relation_type,
          depth,
        });
      }
    } catch {
      // Entity resolution failure is non-fatal
    }
  }

  return connections;
}

async function expandDegree(
  services: ServiceContainer,
  entityIds: string[],
  seenIds: Set<string>,
  depth: number,
  relationTypeFilter?: string
): Promise<Connection[]> {
  const connections: Connection[] = [];
  for (const entityId of entityIds) {
    try {
      const relResult = await (
        services.relationshipService as any
      ).getEntityRelations(entityId);
      if (!relResult.success || !relResult.data) continue;
      const resolved = await resolveConnections({
        services,
        relations: relResult.data,
        sourceId: entityId,
        seenIds,
        depth,
        relationTypeFilter,
      });
      connections.push(...resolved);
    } catch {
      // Expansion failure is non-fatal
    }
  }
  return connections;
}

export async function runNetwork(
  services: ServiceContainer,
  mode: Mode,
  input: NetworkInput
): Promise<SuccessResponse | ErrorResponse> {
  const entityResult = await (services.entityService as any).getEntity(
    input.entity_id
  );
  if (!entityResult.success || !entityResult.data) {
    return errorEnvelope(
      ErrorCode.ENTITY_NOT_FOUND,
      `Entity not found: ${input.entity_id}`
    );
  }

  const centerEntity = entityResult.data;
  const seenIds = new Set<string>([input.entity_id]);
  const allConnections: Connection[] = [];

  // Degree 1
  const relResult = await (
    services.relationshipService as any
  ).getEntityRelations(input.entity_id);
  const degree1Relations =
    relResult.success && relResult.data ? relResult.data : [];
  const degree1 = await resolveConnections({
    services,
    relations: degree1Relations,
    sourceId: input.entity_id,
    seenIds,
    depth: 1,
    relationTypeFilter: input.relation_type,
  });
  allConnections.push(...degree1);

  // Degree 2
  if (input.depth >= 2) {
    const d2 = await expandDegree(
      services,
      degree1.map((c) => c.entity_id),
      seenIds,
      2,
      input.relation_type
    );
    allConnections.push(...d2);
  }

  // Degree 3
  if (input.depth >= 3) {
    const d3Ids = allConnections
      .filter((c) => c.depth === 2)
      .map((c) => c.entity_id);
    const d3 = await expandDegree(
      services,
      d3Ids,
      seenIds,
      3,
      input.relation_type
    );
    allConnections.push(...d3);
  }

  return successEnvelope(
    {
      center: { entity_id: input.entity_id, name: entityName(centerEntity) },
      connections: allConnections,
      total: allConnections.length,
    },
    mode
  );
}
