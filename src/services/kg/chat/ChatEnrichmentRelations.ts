// SPDX-License-Identifier: EUPL-1.2
/**
 * ChatEnrichmentRelations — relation + note helper functions for
 * ChatEnrichmentService. Extracted to a sibling module so the service
 * file stays under the 500-line cap. All exports depend only on
 * injected service collaborators, not on ChatEnrichmentService state.
 */

import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { extractCompany as parseCompany } from './ChatEnrichmentParsers';
import type {
  EnrichmentResult,
  RelationProposal,
} from './ChatEnrichmentService';

export interface EntityServiceLite {
  createEntity(
    type: string,
    properties: Record<string, unknown>
  ): Promise<ServiceResult<{ id?: string } | undefined>>;
}

export interface RelationshipServiceLite {
  createRelation(params: {
    from: string;
    to: string;
    type: string;
    properties?: Record<string, unknown>;
  }): Promise<ServiceResult<unknown>>;
}

export interface SearchServiceLite {
  semanticSearch(options: {
    query: string;
    entity_types?: string[];
    limit?: number;
  }): Promise<
    ServiceResult<
      Array<{
        entity_id?: string;
        id?: string;
        name?: string;
        score?: number;
      }>
    >
  >;
}

export interface NoteAppenderLite {
  appendContactToNote(
    relativePath: string,
    contact: { name: string; entity_id: string }
  ): Promise<ServiceResult<void>>;
}

export interface SessionNoteLookupLite {
  getEventNotePath(session_id: string): string | null;
}

/**
 * Parse relation proposals (company works_at) from a message.
 */
export async function parseRelationProposals(
  message: string,
  targetEntityId: string,
  searchService: SearchServiceLite
): Promise<RelationProposal[]> {
  const relations: RelationProposal[] = [];
  const companyName = parseCompany(message);
  if (!companyName) return relations;
  const proposal = await resolveCompanyRelation(
    companyName,
    targetEntityId,
    searchService
  );
  if (proposal) relations.push(proposal);
  return relations;
}

/**
 * Search for an existing company entity; propose works_at relation.
 * On search failure or empty result, propose creating a new company.
 */
export async function resolveCompanyRelation(
  companyName: string,
  _targetEntityId: string,
  searchService: SearchServiceLite
): Promise<RelationProposal | null> {
  const base: RelationProposal = {
    relation_type: 'works_at',
    target_entity_type: 'Company',
    target_entity_name: companyName,
    action: 'create-relation',
  };
  try {
    const searchResult = await searchService.semanticSearch({
      query: companyName,
      entity_types: ['Company'],
      limit: 1,
    });
    const hit = searchResult.success ? searchResult.data?.[0] : undefined;
    if (hit) {
      return {
        ...base,
        target_entity_name: hit.name ?? companyName,
        target_entity_id: hit.entity_id ?? hit.id,
      };
    }
    return base;
  } catch (error) {
    logger.warn('ChatEnrichmentRelations: company search failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return base;
  }
}

/**
 * Try to create an entity for a relation whose target wasn't resolved.
 * Returns { entity_id, name } on success, null on failure (logged).
 */
async function createMissingTarget(
  rel: RelationProposal,
  entityService: EntityServiceLite
): Promise<{ entity_id: string; name: string } | null> {
  try {
    const created = await entityService.createEntity(rel.target_entity_type, {
      name: rel.target_entity_name,
    });
    if (created.success && created.data?.id) {
      return { entity_id: created.data.id, name: rel.target_entity_name };
    }
    logger.warn('ChatEnrichmentRelations: create-new entity failed', {
      type: rel.target_entity_type,
      name: rel.target_entity_name,
      error: created.error,
    });
  } catch (error) {
    logger.warn('ChatEnrichmentRelations: create-new entity threw', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return null;
}

/**
 * P-4: for each relation, resolve or create the target entity, then
 * create the relation. Returns the list of newly-created entities so
 * the caller can wire the FR-AC9 note-append hook, plus an optional
 * error describing the first failure encountered.
 *
 * Relation creation failures used to be silently ignored — the review
 * flagged this as HIGH because a Company entity could be created and
 * then stranded with no `works_at` link, producing orphan companies.
 */
export async function applyRelationProposals(
  enrichment: EnrichmentResult,
  targetEntityId: string,
  entityService: EntityServiceLite,
  relationshipService: RelationshipServiceLite
): Promise<{
  newlyCreated: Array<{ entity_id: string; name: string }>;
  error?: string;
}> {
  const newlyCreated: Array<{ entity_id: string; name: string }> = [];
  for (const rel of enrichment.relations) {
    let targetId = rel.target_entity_id;
    if (!targetId) {
      const created = await createMissingTarget(rel, entityService);
      if (!created) continue;
      targetId = created.entity_id;
      newlyCreated.push(created);
    }
    if (!targetId) continue;
    const relResult = await relationshipService.createRelation({
      from: targetEntityId,
      to: targetId,
      type: rel.relation_type,
    });
    if (relResult && relResult.success === false) {
      const err =
        relResult.error ?? `Failed to create ${rel.relation_type} relation`;
      logger.warn('ChatEnrichmentRelations: relation creation failed', {
        targetEntityId,
        to: targetId,
        relation_type: rel.relation_type,
        error: err,
      });
      return { newlyCreated, error: err };
    }
  }
  return { newlyCreated };
}

/**
 * P-5 FR-AC9: append newly-created entities to the session's event
 * note when one is registered. All missing-dependency paths are
 * no-ops — the hook is intentionally best-effort.
 */
export async function maybeAppendToEventNote(
  sessionId: string | undefined,
  newlyCreated: Array<{ entity_id: string; name: string }>,
  noteService?: NoteAppenderLite,
  sessionService?: SessionNoteLookupLite
): Promise<void> {
  if (
    !sessionId ||
    !noteService ||
    !sessionService ||
    newlyCreated.length === 0
  ) {
    return;
  }
  const notePath = sessionService.getEventNotePath(sessionId);
  if (!notePath) return;

  for (const c of newlyCreated) {
    const appendResult = await noteService.appendContactToNote(notePath, c);
    if (!appendResult.success) {
      logger.warn('ChatEnrichmentRelations: note append failed', {
        notePath,
        entity_id: c.entity_id,
        error: appendResult.error,
      });
    }
  }
}
