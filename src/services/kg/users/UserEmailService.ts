// SPDX-License-Identifier: EUPL-1.2
/**
 * UserEmailService — owns every operation that touches the set of
 * email addresses belonging to the current user.
 *
 * Storage model (per architectural decision, option A): each email
 * address is a first-class Email entity linked to the User entity via
 * a `has_email` relation, mirroring the Contact <-> Email pattern.
 * This keeps the user's own addresses in the knowledge graph, so
 * downstream features (calendar connectors inferring colleague
 * relationships from shared meeting attendance) can reuse the same
 * queries used for contacts.
 *
 * The service is split out from UserService to keep each module
 * focused — UserService already handles auth, sessions, preferences,
 * and onboarding; piling email management on top makes it hard to
 * maintain.
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { logger } from '../../../utils/logger';

export interface UserEmail {
  /** Email entity id */
  id: string;
  address: string;
  type: 'work' | 'personal' | 'other';
  is_primary: boolean;
}

export interface AddUserEmailOptions {
  address: string;
  type?: 'work' | 'personal' | 'other';
  is_primary?: boolean;
}

export interface UpdateUserEmailOptions {
  email_id: string;
  address?: string;
  type?: 'work' | 'personal' | 'other';
  is_primary?: boolean;
}

/**
 * Loose service shapes — we call these services via duck-typing. Same
 * pattern used across UserService / ContactRelationService, because
 * the full facade types would pull in heavy circular imports and
 * their overloaded signatures are hard to describe narrowly.
 */
type EntityServiceLike = any;
type RelationshipServiceLike = any;

interface UserServiceLike {
  getCurrentUser(): Promise<ServiceResult<{ id: string } | null>>;
}

export class UserEmailService extends BaseService {
  constructor(
    db: IDatabaseAccess,
    private entityService: EntityServiceLike,
    private relationshipService: RelationshipServiceLike,
    private userService: UserServiceLike
  ) {
    super('UserEmailService', db as any);
  }

  protected async initializeService(): Promise<void> {
    logger.debug('UserEmailService initialized');
  }

  /** Get all emails owned by the current user. */
  async list(): Promise<ServiceResult<UserEmail[]>> {
    return safeExecute(
      async () => {
        const userId = await this.requireCurrentUserId();
        return this.listForUser(userId);
      },
      { service: this.serviceName, operation: 'list' }
    );
  }

  /**
   * Add a new email to the current user. Creates an Email entity and
   * a has_email relation. When `is_primary` is true, any previously
   * primary email is demoted first so only one is flagged at a time.
   */
  async add(options: AddUserEmailOptions): Promise<ServiceResult<UserEmail>> {
    return safeExecute(
      async () => {
        const userId = await this.requireCurrentUserId();

        if (options.is_primary) {
          await this.demoteExistingPrimary(userId);
        }

        const entityRes = await this.entityService.createEntity({
          type: 'Email',
          name: options.address,
          data: { address: options.address },
        });
        if (!entityRes.success || !entityRes.data) {
          throw new Error(entityRes.error || 'Failed to create Email entity');
        }

        const relationRes = await this.relationshipService.createRelation({
          from: userId,
          to: entityRes.data.id,
          type: 'has_email',
          properties: {
            is_primary: !!options.is_primary,
            type: options.type || 'work',
          },
        });
        if (!relationRes.success) {
          throw new Error(
            relationRes.error || 'Failed to create has_email relation'
          );
        }

        return {
          id: entityRes.data.id,
          address: options.address,
          type: options.type || 'work',
          is_primary: !!options.is_primary,
        };
      },
      { service: this.serviceName, operation: 'add' }
    );
  }

  /**
   * Update an existing user email. Rewrites the Email entity address
   * when `address` is provided and updates the has_email relation's
   * `type` / `is_primary` when provided. Promoting a new primary
   * demotes the existing one.
   */
  async update(options: UpdateUserEmailOptions): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        const userId = await this.requireCurrentUserId();

        if (options.address !== undefined) {
          await this.entityService.updateEntity({
            id: options.email_id,
            data: { address: options.address },
          });
        }

        if (options.is_primary === true) {
          await this.demoteExistingPrimary(userId, options.email_id);
        }

        if (options.type !== undefined || options.is_primary !== undefined) {
          await this.patchRelation(userId, options.email_id, {
            ...(options.type !== undefined ? { type: options.type } : {}),
            ...(options.is_primary !== undefined
              ? { is_primary: options.is_primary }
              : {}),
          });
        }
      },
      { service: this.serviceName, operation: 'update' }
    );
  }

  /**
   * Remove a user email. Deletes the has_email relation and the Email
   * entity (user-owned addresses are not shared with contacts, so the
   * entity can go with the relation).
   */
  async remove(emailId: string): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        const userId = await this.requireCurrentUserId();

        const rels = await this.relationshipService.queryRelations({
          from_entity_id: userId,
          relation_type: 'has_email',
          to_entity_id: emailId,
        });
        if (rels.success && rels.data) {
          for (const rel of rels.data) {
            await this.relationshipService.deleteRelation(rel.id);
          }
        }

        await this.entityService.deleteEntity(emailId);
      },
      { service: this.serviceName, operation: 'remove' }
    );
  }

  // ----- internals -----

  private async requireCurrentUserId(): Promise<string> {
    const res = await this.userService.getCurrentUser();
    if (!res.success || !res.data) {
      throw new Error('No current user found');
    }
    return res.data.id;
  }

  private async listForUser(userId: string): Promise<UserEmail[]> {
    const relRes = await this.relationshipService.queryRelations({
      from_entity_id: userId,
      relation_type: 'has_email',
    });
    if (!relRes.success || !relRes.data) return [];

    const emails: UserEmail[] = [];
    for (const rel of relRes.data) {
      const entityRes = await this.entityService.getEntity(rel.to_entity_id);
      if (!entityRes.success || !entityRes.data) continue;
      const props = (entityRes.data.properties as Record<string, any>) || {};
      const relProps = (rel.properties as Record<string, any>) || {};
      emails.push({
        id: entityRes.data.id,
        address: (props.address as string) || '',
        type: (relProps.type as UserEmail['type']) || 'work',
        is_primary: !!relProps.is_primary,
      });
    }
    return emails;
  }

  private async demoteExistingPrimary(
    userId: string,
    exceptEmailId?: string
  ): Promise<void> {
    const rels = await this.relationshipService.queryRelations({
      from_entity_id: userId,
      relation_type: 'has_email',
    });
    if (!rels.success || !rels.data) return;

    for (const rel of rels.data) {
      if (rel.to_entity_id === exceptEmailId) continue;
      const props = (rel.properties as Record<string, any>) || {};
      if (!props.is_primary) continue;
      if (typeof this.relationshipService.updateRelation === 'function') {
        // RelationshipServiceFacade.updateRelation signature is
        // (id, updates, userId) — three positional args, NOT a single
        // object. Passing { id, properties } silently no-ops.
        await this.relationshipService.updateRelation(rel.id, {
          properties: { ...props, is_primary: false },
        });
      }
    }
  }

  private async patchRelation(
    userId: string,
    emailId: string,
    patch: Record<string, unknown>
  ): Promise<void> {
    const rels = await this.relationshipService.queryRelations({
      from_entity_id: userId,
      relation_type: 'has_email',
      to_entity_id: emailId,
    });
    if (!rels.success || !rels.data) return;

    for (const rel of rels.data) {
      const merged = {
        ...((rel.properties as Record<string, any>) || {}),
        ...patch,
      };
      if (typeof this.relationshipService.updateRelation === 'function') {
        await this.relationshipService.updateRelation(rel.id, {
          properties: merged,
        });
      }
    }
  }
}
