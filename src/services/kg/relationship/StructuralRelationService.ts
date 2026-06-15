// SPDX-License-Identifier: EUPL-1.2
import { STRUCTURAL_RELATION_RULES } from './structuralRelationRules';
import { logger } from '../../../utils/logger';

export interface StructuralWiringPayload {
  entityId: string;
  fields: Record<string, string | undefined>;
  source: string;
  userId?: string;
}

export interface StructuralWiringResult {
  created: number;
  skipped: number;
  errors: number;
}

// Narrow dependency interfaces — callers inject the full facades but only
// these methods are used, keeping the dependency surface minimal.
export interface StructuralRelationServiceLike {
  relationExists(
    from: string,
    to: string,
    type: string
  ): Promise<{ success: boolean; data?: boolean }>;
  createRelation(options: {
    from: string;
    to: string;
    type: string;
    confidence: number;
    tier: string;
    source: string;
    userId?: string;
  }): Promise<{ success: boolean; data?: unknown; error?: string }>;
}

export interface StructuralEntityServiceLike {
  createEntity(options: {
    type: string;
    name: string;
    data: Record<string, unknown>;
    userId?: string;
  }): Promise<{ success: boolean; data?: { id: string }; error?: string }>;
}

export interface StructuralSearchServiceLike {
  searchByName(
    name: string,
    entityType?: string
  ): Promise<{
    success: boolean;
    data?: Array<{ id: string; name?: string }>;
  }>;
}

export class StructuralRelationService {
  constructor(
    private readonly relationshipService: StructuralRelationServiceLike,
    private readonly entityService: StructuralEntityServiceLike,
    private readonly searchService: StructuralSearchServiceLike
  ) {}

  async wireRelations(
    payload: StructuralWiringPayload
  ): Promise<StructuralWiringResult> {
    const result: StructuralWiringResult = {
      created: 0,
      skipped: 0,
      errors: 0,
    };

    for (const [fieldKey, relationType] of STRUCTURAL_RELATION_RULES) {
      const value = payload.fields[fieldKey];
      if (!value?.trim()) continue;

      try {
        const targetEntityId = await this.resolveTargetEntity(
          fieldKey,
          value.trim(),
          payload.userId
        );

        if (!targetEntityId) {
          logger.warn('StructuralRelationService: could not resolve entity', {
            fieldKey,
            entityId: payload.entityId,
          });
          result.errors++;
          continue;
        }

        const existsResult = await this.relationshipService.relationExists(
          payload.entityId,
          targetEntityId,
          relationType
        );

        if (existsResult.data === true) {
          result.skipped++;
          continue;
        }

        const createResult = await this.relationshipService.createRelation({
          from: payload.entityId,
          to: targetEntityId,
          type: relationType,
          confidence: 1.0,
          tier: 'structural',
          source: payload.source,
          userId: payload.userId,
        });

        if (createResult.success) {
          result.created++;
        } else {
          logger.warn('StructuralRelationService: createRelation failed', {
            entityId: payload.entityId,
            targetEntityId,
            relationType,
            error: createResult.error,
          });
          result.errors++;
        }
      } catch (err) {
        logger.warn('StructuralRelationService: error wiring field', {
          fieldKey,
          entityId: payload.entityId,
          error: err instanceof Error ? err.message : String(err),
        });
        result.errors++;
      }
    }

    return result;
  }

  private async resolveTargetEntity(
    fieldKey: string,
    value: string,
    userId?: string
  ): Promise<string | null> {
    if (fieldKey === 'company') {
      return this.resolveCompany(value, userId);
    }
    if (fieldKey === 'email') {
      return this.resolveSimpleEntity(
        'Email',
        value,
        { address: value, type: 'work' },
        userId
      );
    }
    if (fieldKey === 'phone') {
      return this.resolveSimpleEntity(
        'Phone',
        value,
        { number: value },
        userId
      );
    }
    if (fieldKey === 'linkedin_url') {
      return this.resolveSimpleEntity(
        'SocialProfile',
        value,
        { url: value, platform: 'linkedin' },
        userId
      );
    }
    return null;
  }

  private async resolveCompany(
    name: string,
    userId?: string
  ): Promise<string | null> {
    const normalized = name.trim().replaceAll(/\s+/g, ' ');

    const searchResult = await this.searchService.searchByName(
      normalized,
      'Company'
    );
    if (searchResult.data?.length) {
      const exact = searchResult.data.find(
        (c) => (c.name ?? '').trim().toLowerCase() === normalized.toLowerCase()
      );
      if (exact) return exact.id;
    }

    const createResult = await this.entityService.createEntity({
      type: 'Company',
      name: normalized,
      data: { name: normalized },
      userId,
    });
    return createResult.data?.id ?? null;
  }

  private async resolveSimpleEntity(
    entityType: string,
    name: string,
    data: Record<string, unknown>,
    userId?: string
  ): Promise<string | null> {
    const searchResult = await this.searchService.searchByName(
      name,
      entityType
    );
    if (searchResult.data?.length) {
      const exact = searchResult.data.find(
        (e) => (e.name ?? '').toLowerCase() === name.toLowerCase()
      );
      if (exact) return exact.id;
    }

    const createResult = await this.entityService.createEntity({
      type: entityType,
      name,
      data,
      userId,
    });
    return createResult.data?.id ?? null;
  }
}
