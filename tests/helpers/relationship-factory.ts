/**
 * Relationship Factory System for PersonalFlow CRM Testing
 *
 * Provides utilities for creating test relationships between entities
 * in the Knowledge Graph architecture.
 *
 * @module tests/helpers/relationship-factory
 */

import { faker } from '@faker-js/faker';
import type { Relation } from '../../src/services/kg/RelationshipService.types';
import type { Entity } from '../../src/types/kg/entity.types';

export interface RelationFactoryOptions {
  /** Override specific property values */
  properties?: Record<string, unknown>;
  /** Metadata for the relationship */
  metadata?: Record<string, unknown>;
}

/**
 * Factory for generating test relationships with realistic data.
 *
 * @example
 * ```typescript
 * // Create a simple relationship
 * const relation = RelationshipFactory.createRelation(
 *   contactId,
 *   emailId,
 *   'has_email'
 * );
 *
 * // Create with properties
 * const relation = RelationshipFactory.createRelation(
 *   contactId,
 *   emailId,
 *   'has_email',
 *   { properties: { is_primary: true } }
 * );
 * ```
 */
export class RelationshipFactory {
  /**
   * Create a generic relationship between two entities
   */
  static createRelation(
    sourceId: string,
    targetId: string,
    relationType: string,
    options: RelationFactoryOptions = {}
  ): Partial<Relation> {
    return {
      from_entity_id: sourceId,
      to_entity_id: targetId,
      relation_type: relationType,
      properties: options.properties || {},
      confidence: 1.0,
      source: 'test',
      // created_at / updated_at are DB-managed (DEFAULT CURRENT_TIMESTAMP)
      // and the canonical Relation shape expects Date | undefined here, not
      // string. Drop them from the factory; seedRelations supplies its own.
    };
  }

  /**
   * Create a "has_email" relationship
   */
  static createHasEmail(
    contactId: string,
    emailId: string,
    options: RelationFactoryOptions = {}
  ): Partial<Relation> {
    return this.createRelation(contactId, emailId, 'has_email', {
      properties: {
        is_primary: false,
        is_verified: faker.datatype.boolean(),
        ...options.properties,
      },
      ...options,
    });
  }

  /**
   * Create a "has_phone" relationship
   */
  static createHasPhone(
    contactId: string,
    phoneId: string,
    options: RelationFactoryOptions = {}
  ): Partial<Relation> {
    return this.createRelation(contactId, phoneId, 'has_phone', {
      properties: {
        is_primary: false,
        is_verified: faker.datatype.boolean(),
        ...options.properties,
      },
      ...options,
    });
  }

  /**
   * Create a "works_at" relationship
   */
  static createWorksAt(
    contactId: string,
    companyId: string,
    options: RelationFactoryOptions = {}
  ): Partial<Relation> {
    return this.createRelation(contactId, companyId, 'works_at', {
      properties: {
        is_current: true,
        start_date: faker.date.past({ years: 5 }).toISOString(),
        title: faker.person.jobTitle(),
        department: faker.commerce.department(),
        ...options.properties,
      },
      ...options,
    });
  }

  /**
   * Create a "knows" relationship (person-to-person)
   */
  static createKnows(
    contactId1: string,
    contactId2: string,
    options: RelationFactoryOptions = {}
  ): Partial<Relation> {
    return this.createRelation(contactId1, contactId2, 'knows', {
      properties: {
        relationship_type: faker.helpers.arrayElement([
          'colleague',
          'friend',
          'family',
          'acquaintance',
        ]),
        strength: faker.number.float({ min: 0, max: 1, fractionDigits: 2 }),
        since: faker.date.past({ years: 10 }).toISOString(),
        ...options.properties,
      },
      ...options,
    });
  }

  /**
   * Create an "attended" relationship (person-meeting)
   */
  static createAttended(
    contactId: string,
    meetingId: string,
    options: RelationFactoryOptions = {}
  ): Partial<Relation> {
    return this.createRelation(contactId, meetingId, 'attended', {
      properties: {
        role: faker.helpers.arrayElement([
          'organizer',
          'participant',
          'optional',
        ]),
        rsvp_status: faker.helpers.arrayElement([
          'accepted',
          'declined',
          'tentative',
        ]),
        attended: faker.datatype.boolean(),
        ...options.properties,
      },
      ...options,
    });
  }

  /**
   * Create a "tagged_with" relationship
   */
  static createTaggedWith(
    entityId: string,
    tagId: string,
    options: RelationFactoryOptions = {}
  ): Partial<Relation> {
    return this.createRelation(entityId, tagId, 'tagged_with', {
      properties: {
        tagged_by: 'user',
        ...options.properties,
      },
      ...options,
    });
  }

  /**
   * Create a "related_to" relationship (generic)
   */
  static createRelatedTo(
    entityId1: string,
    entityId2: string,
    options: RelationFactoryOptions = {}
  ): Partial<Relation> {
    return this.createRelation(entityId1, entityId2, 'related_to', {
      properties: {
        strength: faker.number.float({ min: 0, max: 1, fractionDigits: 2 }),
        ...options.properties,
      },
      ...options,
    });
  }

  /**
   * Create a "duplicate_of" relationship
   */
  static createDuplicateOf(
    entityId1: string,
    entityId2: string,
    options: RelationFactoryOptions = {}
  ): Partial<Relation> {
    return this.createRelation(entityId1, entityId2, 'duplicate_of', {
      properties: {
        similarity_score: faker.number.float({
          min: 0.8,
          max: 1.0,
          fractionDigits: 2,
        }),
        detection_method: faker.helpers.arrayElement([
          'semantic',
          'fuzzy',
          'exact',
          'manual',
        ]),
        ...options.properties,
      },
      ...options,
    });
  }

  /**
   * Create a "parent_of" relationship (hierarchical)
   */
  static createParentOf(
    parentId: string,
    childId: string,
    options: RelationFactoryOptions = {}
  ): Partial<Relation> {
    return this.createRelation(parentId, childId, 'parent_of', {
      properties: {
        hierarchy_level: faker.number.int({ min: 1, max: 5 }),
        ...options.properties,
      },
      ...options,
    });
  }
}

/**
 * Relationship Graph Builders
 *
 * Create complex graph structures for testing network operations
 */

/**
 * Create a linear chain of entities: A → B → C → D
 *
 * @example
 * ```typescript
 * const chain = await createEntityChain(db, 4, 'knows');
 * // Returns: [entityA, entityB, entityC, entityD]
 * // With relationships: A→B, B→C, C→D
 * ```
 */
export interface EntityChainNode {
  entity: Entity;
  relation?: Partial<Relation>;
}

export async function createLinearChain(
  entities: Entity[],
  relationType: string = 'related_to',
  options: RelationFactoryOptions = {}
): Promise<Array<Partial<Relation>>> {
  if (entities.length < 2) {
    throw new Error('Chain requires at least 2 entities');
  }

  const relations: Array<Partial<Relation>> = [];

  for (let i = 0; i < entities.length - 1; i++) {
    relations.push(
      RelationshipFactory.createRelation(
        entities[i].id,
        entities[i + 1].id,
        relationType,
        options
      )
    );
  }

  return relations;
}

/**
 * Create a circular relationship graph: A → B → C → A
 *
 * @example
 * ```typescript
 * const cycle = await createCircularGraph(db, [entityA, entityB, entityC], 'knows');
 * ```
 */
export async function createCircularGraph(
  entities: Entity[],
  relationType: string = 'related_to',
  options: RelationFactoryOptions = {}
): Promise<Array<Partial<Relation>>> {
  if (entities.length < 3) {
    throw new Error('Circular graph requires at least 3 entities');
  }

  const relations = await createLinearChain(entities, relationType, options);

  // Add closing relationship from last to first
  relations.push(
    RelationshipFactory.createRelation(
      entities[entities.length - 1].id,
      entities[0].id,
      relationType,
      options
    )
  );

  return relations;
}

/**
 * Create a star graph: Hub entity connected to all others
 *
 * @example
 * ```typescript
 * const star = await createStarGraph(db, hub, [spoke1, spoke2, spoke3], 'knows');
 * ```
 */
export async function createStarGraph(
  hubEntity: Entity,
  spokeEntities: Entity[],
  relationType: string = 'related_to',
  options: RelationFactoryOptions = {}
): Promise<Array<Partial<Relation>>> {
  return spokeEntities.map((spoke) =>
    RelationshipFactory.createRelation(
      hubEntity.id,
      spoke.id,
      relationType,
      options
    )
  );
}

/**
 * Create a fully connected graph (complete graph)
 * Every entity is connected to every other entity
 *
 * @example
 * ```typescript
 * const complete = await createCompleteGraph(db, [e1, e2, e3], 'knows');
 * ```
 */
export async function createCompleteGraph(
  entities: Entity[],
  relationType: string = 'related_to',
  options: RelationFactoryOptions = {}
): Promise<Array<Partial<Relation>>> {
  const relations: Array<Partial<Relation>> = [];

  for (let i = 0; i < entities.length; i++) {
    for (let j = i + 1; j < entities.length; j++) {
      relations.push(
        RelationshipFactory.createRelation(
          entities[i].id,
          entities[j].id,
          relationType,
          options
        )
      );
    }
  }

  return relations;
}

/**
 * Create a tree structure (hierarchical)
 *
 * @example
 * ```typescript
 * const tree = await createTreeStructure(db, root, [child1, child2], 2);
 * // Creates: root → child1 → grandchild1
 * //                → child2 → grandchild2
 * ```
 */
export interface TreeNode {
  entity: Entity;
  children: TreeNode[];
}

export async function createTreeStructure(
  rootEntity: Entity,
  childEntities: Entity[],
  depth: number = 1,
  options: RelationFactoryOptions = {}
): Promise<Array<Partial<Relation>>> {
  const relations: Array<Partial<Relation>> = [];

  childEntities.forEach((child) => {
    relations.push(
      RelationshipFactory.createRelation(
        rootEntity.id,
        child.id,
        'parent_of',
        options
      )
    );
  });

  return relations;
}

/**
 * Create a contact with full relationship context
 * (emails, phones, company, meetings, notes, tags)
 *
 * @example
 * ```typescript
 * const fullContext = await createContactWithFullContext(db, contact);
 * // Returns all created entities and relationships
 * ```
 */
export interface ContactContext {
  contact: Entity;
  emails: Entity[];
  phones: Entity[];
  company?: Entity;
  meetings: Entity[];
  notes: Entity[];
  tags: Entity[];
  relations: Array<Partial<Relation>>;
}

export async function createContactRelationshipContext(
  contact: Entity,
  emails: Entity[] = [],
  phones: Entity[] = [],
  company?: Entity,
  meetings: Entity[] = [],
  notes: Entity[] = [],
  tags: Entity[] = []
): Promise<Array<Partial<Relation>>> {
  const relations: Array<Partial<Relation>> = [];

  // Email relationships
  emails.forEach((email, index) => {
    relations.push(
      RelationshipFactory.createHasEmail(contact.id, email.id, {
        properties: { is_primary: index === 0 },
      })
    );
  });

  // Phone relationships
  phones.forEach((phone, index) => {
    relations.push(
      RelationshipFactory.createHasPhone(contact.id, phone.id, {
        properties: { is_primary: index === 0 },
      })
    );
  });

  // Company relationship
  if (company) {
    relations.push(
      RelationshipFactory.createWorksAt(contact.id, company.id, {
        properties: { is_current: true },
      })
    );
  }

  // Meeting relationships
  meetings.forEach((meeting) => {
    relations.push(
      RelationshipFactory.createAttended(contact.id, meeting.id, {
        properties: { role: 'participant' },
      })
    );
  });

  // Note relationships
  notes.forEach((note) => {
    relations.push(RelationshipFactory.createRelatedTo(contact.id, note.id));
  });

  // Tag relationships
  tags.forEach((tag) => {
    relations.push(RelationshipFactory.createTaggedWith(contact.id, tag.id));
  });

  return relations;
}
