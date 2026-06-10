// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import {
  KgContactEmailResolver,
  KgTaggedWithChecker,
  type EmailEntitySearchLike,
  type RelationQueryLike,
} from '../../../../../../src/services/kg/workflows/email-metadata/KgEmailMetadataAdapters';
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';

function emailEntity(id: string): Entity {
  return {
    id,
    type: 'Email',
    name: 'x@y.com',
    properties: {},
    confidence: 1,
    is_current: 1,
    deleted_at: null,
  };
}

describe('KgContactEmailResolver', () => {
  it('resolves an email to the owning contact via has_email', async () => {
    const search: EmailEntitySearchLike = {
      findByEmail: vi.fn(async () => ({
        success: true,
        data: [emailEntity('e-1')],
      })),
    };
    const relations: RelationQueryLike = {
      queryRelations: vi.fn(async () => ({
        success: true,
        data: [
          {
            id: 'r-1',
            from_entity_id: 'c-alice',
            to_entity_id: 'e-1',
            relation_type: 'has_email',
          },
        ],
      })),
    };
    const resolver = new KgContactEmailResolver(search, relations);
    expect(await resolver.resolveContactIdByEmail('alice@acme.com')).toBe(
      'c-alice'
    );
    expect(relations.queryRelations).toHaveBeenCalledWith({
      to_entity_id: 'e-1',
      relation_type: 'has_email',
      is_current: true,
    });
  });

  it('returns null when no email entity matches', async () => {
    const search: EmailEntitySearchLike = {
      findByEmail: vi.fn(async () => ({ success: true, data: [] })),
    };
    const relations: RelationQueryLike = {
      queryRelations: vi.fn(),
    };
    const resolver = new KgContactEmailResolver(search, relations);
    expect(await resolver.resolveContactIdByEmail('nobody@x.com')).toBeNull();
    expect(relations.queryRelations).not.toHaveBeenCalled();
  });

  it('returns null when the email entity has no owning contact', async () => {
    const search: EmailEntitySearchLike = {
      findByEmail: vi.fn(async () => ({
        success: true,
        data: [emailEntity('e-1')],
      })),
    };
    const relations: RelationQueryLike = {
      queryRelations: vi.fn(async () => ({ success: true, data: [] })),
    };
    const resolver = new KgContactEmailResolver(search, relations);
    expect(await resolver.resolveContactIdByEmail('orphan@x.com')).toBeNull();
  });
});

describe('KgTaggedWithChecker', () => {
  it('returns true when an active tagged_with relation exists', async () => {
    const relations: RelationQueryLike = {
      queryRelations: vi.fn(async () => ({
        success: true,
        data: [
          {
            id: 'r-1',
            from_entity_id: 'c-alice',
            to_entity_id: 't-falcon',
            relation_type: 'tagged_with',
          },
        ],
      })),
    };
    const checker = new KgTaggedWithChecker(relations);
    expect(await checker.hasActiveTaggedWith('c-alice', 't-falcon')).toBe(true);
    expect(relations.queryRelations).toHaveBeenCalledWith({
      from_entity_id: 'c-alice',
      to_entity_id: 't-falcon',
      relation_type: 'tagged_with',
      is_current: true,
    });
  });

  it('returns false when no relation exists', async () => {
    const relations: RelationQueryLike = {
      queryRelations: vi.fn(async () => ({ success: true, data: [] })),
    };
    const checker = new KgTaggedWithChecker(relations);
    expect(await checker.hasActiveTaggedWith('c-alice', 't-falcon')).toBe(
      false
    );
  });
});
