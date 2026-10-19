// SPDX-License-Identifier: EUPL-1.2
/**
 * AttributeDefinitionService — create and list custom attribute definitions
 * and their select options (ADR-0047 decision 1; contract AC-020..AC-022).
 *
 * Slice 1a: Contact attributes only, field types text / number / select /
 * date. Anything else fails closed with `ValidationError`.
 */
import { randomUUID } from 'node:crypto';
import { ValidationError } from '../../../utils/errors';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { AttributeDefinitionRepository } from '../../../repositories/AttributeDefinitionRepository';
import { assertSupportedFieldType } from './attributeCodec';
import type {
  AttributeDefinition,
  AttributeOption,
  FieldType,
} from './records.types';

export const MAX_TITLE_LENGTH = 120;

/** Option colour tokens (names, not hex, so dark mode can remap them). */
export const OPTION_COLORS = [
  'gray',
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
] as const;
export type OptionColor = (typeof OPTION_COLORS)[number];

export interface CreateAttributeInput {
  entity_type: string;
  title: string;
  field_type: FieldType;
  description?: string | null;
  options?: ReadonlyArray<{ title: string; color?: OptionColor }>;
}

export interface UpsertOptionInput {
  attribute_id: string;
  option: {
    id?: string;
    title: string;
    color?: OptionColor;
    position?: number;
  };
}

export interface AttributeDefinitionServiceDeps {
  db: IDatabaseAccess;
  definitions: AttributeDefinitionRepository;
  now?: () => number;
  newId?: () => string;
}

/** snake_case, ASCII, never empty, never starting with a digit. */
export function slugify(title: string): string {
  const base = title
    .normalize('NFKD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '_');
  const trimmed = trimUnderscores(base);
  if (trimmed === '') return 'field';
  return /^\d/.test(trimmed) ? `f_${trimmed}` : trimmed;
}

function trimUnderscores(value: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && value[start] === '_') start++;
  while (end > start && value[end - 1] === '_') end--;
  return value.slice(start, end);
}

function cleanTitle(raw: string, what: string): string {
  const title = raw.trim();
  if (title === '' || title.length > MAX_TITLE_LENGTH) {
    throw new ValidationError(
      `${what} title must be 1-${MAX_TITLE_LENGTH} characters`
    );
  }
  return title;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Error && /UNIQUE constraint failed/.test(error.message)
  );
}

export class AttributeDefinitionService {
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(private readonly deps: AttributeDefinitionServiceDeps) {
    this.now = deps.now ?? Date.now;
    this.newId = deps.newId ?? randomUUID;
  }

  list(input: {
    entity_type: string;
    include_archived?: boolean;
  }): AttributeDefinition[] {
    return this.deps.definitions.listByEntityType(
      input.entity_type,
      input.include_archived ?? false
    );
  }

  create(input: CreateAttributeInput): AttributeDefinition {
    if (input.entity_type !== 'Contact') {
      throw new ValidationError('Only Contact attributes are supported yet', {
        entity_type: input.entity_type,
      });
    }
    assertSupportedFieldType(input.field_type);
    const title = cleanTitle(input.title, 'Attribute');
    const options = (input.options ?? []).map((o) => ({
      title: cleanTitle(o.title, 'Option'),
      color: o.color ?? 'gray',
    }));
    if (options.length > 0 && input.field_type !== 'select') {
      throw new ValidationError('Only select attributes have options');
    }

    const { definitions } = this.deps;
    const id = this.newId();
    const created_at = this.now();
    try {
      this.deps.db.withTransaction(() => {
        definitions.insertDefinition({
          id,
          entity_type: input.entity_type,
          api_slug: this.uniqueSlug(input.entity_type, slugify(title)),
          title,
          description: input.description?.trim() || null,
          field_type: input.field_type,
          config: {},
          position: definitions.nextPosition(input.entity_type),
          created_at,
        });
        options.forEach((option, position) =>
          definitions.insertOption({
            id: this.newId(),
            attribute_id: id,
            title: option.title,
            color: option.color,
            position,
            created_at,
          })
        );
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ValidationError('Option titles must be unique');
      }
      throw error;
    }
    return definitions.findById(id) as AttributeDefinition;
  }

  upsertOption(input: UpsertOptionInput): AttributeOption {
    const { definitions } = this.deps;
    const attribute = definitions.findById(input.attribute_id);
    if (!attribute) {
      throw new ValidationError('Unknown attribute', {
        attribute_id: input.attribute_id,
      });
    }
    if (attribute.field_type !== 'select') {
      throw new ValidationError('Only select attributes have options');
    }
    const title = cleanTitle(input.option.title, 'Option');
    const optionId = input.option.id;
    try {
      if (optionId) {
        const existing = definitions.findOption(optionId);
        if (existing?.attribute_id !== attribute.id) {
          throw new ValidationError('Option does not belong to this attribute');
        }
        definitions.updateOption(optionId, {
          title,
          color: input.option.color,
          position: input.option.position,
        });
        return definitions.findOption(optionId) as AttributeOption;
      }
      const id = this.newId();
      definitions.insertOption({
        id,
        attribute_id: attribute.id,
        title,
        color: input.option.color ?? 'gray',
        position:
          input.option.position ?? definitions.nextOptionPosition(attribute.id),
        created_at: this.now(),
      });
      return definitions.findOption(id) as AttributeOption;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ValidationError('Option titles must be unique');
      }
      throw error;
    }
  }

  private uniqueSlug(entity_type: string, base: string): string {
    let slug = base;
    let suffix = 2;
    while (this.deps.definitions.slugExists(entity_type, slug)) {
      slug = `${base}_${suffix}`;
      suffix++;
    }
    return slug;
  }
}
