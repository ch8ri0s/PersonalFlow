/**
 * Entity Generator
 *
 * Generates entity type definition, Zod schema, and transformer
 */

const fs = require('fs');
const path = require('path');

function generateEntity(args) {
  if (args.length === 0) {
    throw new Error('Entity type name is required. Usage: npm run generate entity <EntityType>');
  }

  const entityType = args[0];

  // Validate entity type (should be PascalCase)
  if (!/^[A-Z][a-zA-Z]*$/.test(entityType)) {
    throw new Error('Entity type must be in PascalCase (e.g., Task, Meeting, Note)');
  }

  generateEntityType(entityType);
  generateEntitySchema(entityType);
  generateEntityTransformer(entityType);

  console.log(`\n✨ Generated entity components for: ${entityType}`);
  console.log(`\nNext steps:`);
  console.log(`1. Add ${entityType} to EntityType union in src/services/kg/EntityService.ts`);
  console.log(`2. Update ValidationService with ${entityType} validation`);
  console.log(`3. Add transformer to src/lib/transformers/index.ts`);
  console.log(`4. Create database migration for ${entityType} if needed`);
}

function generateEntityType(entityType) {
  const typesPath = path.join(process.cwd(), 'src', 'types', 'entities');

  if (!fs.existsSync(typesPath)) {
    fs.mkdirSync(typesPath, { recursive: true });
  }

  const typeFile = path.join(typesPath, `${entityType}.ts`);

  if (fs.existsSync(typeFile)) {
    console.log(`⚠️  Type already exists: ${typeFile}`);
    return;
  }

  const template = `/**
 * ${entityType} Entity Type
 *
 * Knowledge Graph entity for ${entityType}s
 */

import { Entity } from '../services/kg/EntityService';

/**
 * ${entityType} properties (snake_case for database)
 */
export interface ${entityType}Properties {
  // Add your properties here
  name: string;
  description?: string;
  created_at?: string;
  updated_at?: string;
}

/**
 * ${entityType} entity (extends base Entity)
 */
export interface ${entityType}Entity extends Entity {
  type: '${entityType}';
  properties: ${entityType}Properties;
}

/**
 * Frontend ${entityType} model (camelCase for UI)
 */
export interface ${entityType} {
  id: string;
  name: string;
  description?: string;
  createdAt?: Date;
  updatedAt?: Date;
}
`;

  fs.writeFileSync(typeFile, template, 'utf8');
  console.log(`✓ Created type definition: ${typeFile}`);
}

function generateEntitySchema(entityType) {
  const schemasPath = path.join(process.cwd(), 'src', 'schemas', 'entities');

  if (!fs.existsSync(schemasPath)) {
    fs.mkdirSync(schemasPath, { recursive: true });
  }

  const schemaFile = path.join(schemasPath, `${entityType}Schema.ts`);

  if (fs.existsSync(schemaFile)) {
    console.log(`⚠️  Schema already exists: ${schemaFile}`);
    return;
  }

  const template = `/**
 * ${entityType} Zod Schema
 *
 * Validation schemas for ${entityType} entity
 */

import { z } from 'zod';

/**
 * ${entityType} properties schema (database)
 */
export const ${entityType}PropertiesSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
  created_at: z.string().datetime().optional(),
  updated_at: z.string().datetime().optional(),
});

/**
 * ${entityType} entity schema
 */
export const ${entityType}EntitySchema = z.object({
  id: z.string().uuid(),
  type: z.literal('${entityType}'),
  name: z.string().min(1).max(255),
  properties: ${entityType}PropertiesSchema,
  confidence: z.number().min(0).max(1).optional(),
  source: z.string().optional(),
  embedding: z.instanceof(Buffer).nullable().optional(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
  is_current: z.number().min(0).max(1),
});

/**
 * Create ${entityType} request schema
 */
export const Create${entityType}Schema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
  // Add other required fields
});

/**
 * Update ${entityType} request schema
 */
export const Update${entityType}Schema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(1000).optional(),
  // Add other updatable fields
});

/**
 * Type inference
 */
export type ${entityType}Properties = z.infer<typeof ${entityType}PropertiesSchema>;
export type ${entityType}Entity = z.infer<typeof ${entityType}EntitySchema>;
export type Create${entityType}Input = z.infer<typeof Create${entityType}Schema>;
export type Update${entityType}Input = z.infer<typeof Update${entityType}Schema>;
`;

  fs.writeFileSync(schemaFile, template, 'utf8');
  console.log(`✓ Created schema: ${schemaFile}`);
}

function generateEntityTransformer(entityType) {
  const transformersPath = path.join(process.cwd(), 'src', 'lib', 'transformers');

  if (!fs.existsSync(transformersPath)) {
    fs.mkdirSync(transformersPath, { recursive: true });
  }

  const transformerFile = path.join(transformersPath, `${entityType}Transformer.ts`);

  if (fs.existsSync(transformerFile)) {
    console.log(`⚠️  Transformer already exists: ${transformerFile}`);
    return;
  }

  const template = `/**
 * ${entityType} Transformer
 *
 * Converts between database entities (snake_case) and frontend models (camelCase)
 */

import type { Entity } from '../../services/kg/EntityService';
import type { ${entityType} } from '../../types/entities/${entityType}';
import type { DatabaseService } from '../../types/services';

/**
 * Transform Entity to ${entityType} (database → frontend)
 */
export async function transformEntityTo${entityType}(
  entity: Entity,
  db?: DatabaseService
): Promise<${entityType}> {
  const props = entity.properties || {};

  return {
    id: entity.id,
    name: props.name || entity.name || '',
    description: props.description,
    createdAt: entity.created_at ? new Date(entity.created_at) : undefined,
    updatedAt: entity.updated_at ? new Date(entity.updated_at) : undefined,
  };
}

/**
 * Transform ${entityType} to Entity (frontend → database)
 */
export function transform${entityType}ToEntity(
  ${entityType.toLowerCase()}: Partial<${entityType}>
): Partial<Entity> {
  return {
    type: '${entityType}',
    name: ${entityType.toLowerCase()}.name || '',
    properties: {
      name: ${entityType.toLowerCase()}.name || '',
      description: ${entityType.toLowerCase()}.description,
      created_at: ${entityType.toLowerCase()}.createdAt?.toISOString(),
      updated_at: ${entityType.toLowerCase()}.updatedAt?.toISOString(),
    },
  };
}

/**
 * Batch transform entities to ${entityType}s
 */
export async function transformEntitiesTo${entityType}s(
  entities: Entity[],
  db?: DatabaseService
): Promise<${entityType}[]> {
  return Promise.all(
    entities.map(entity => transformEntityTo${entityType}(entity, db))
  );
}
`;

  fs.writeFileSync(transformerFile, template, 'utf8');
  console.log(`✓ Created transformer: ${transformerFile}`);
}

module.exports = generateEntity;
