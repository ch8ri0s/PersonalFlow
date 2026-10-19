// SPDX-License-Identifier: EUPL-1.2
/**
 * SavedViewService — `kg:view:{list,create,update}` for Contact table views
 * (contract AC-051, AC-052).
 *
 * `config` is parsed by `ViewConfigSchema` and its filter compiled once
 * before every write, so a saved view can never hold a filter the compiler
 * would reject at query time (fail closed at save, not at load).
 */
import { randomUUID } from 'node:crypto';
import { ValidationError } from '../../../utils/errors';
import type { AttributeDefinitionRepository } from '../../../repositories/AttributeDefinitionRepository';
import type {
  SavedView,
  SavedViewRepository,
} from '../../../repositories/SavedViewRepository';
import { compileFilter } from './FilterCompiler';
import { ViewConfigSchema, type ViewConfig } from './filterAst';

export const MAX_VIEW_NAME_LENGTH = 80;

export interface SavedViewServiceDeps {
  definitions: AttributeDefinitionRepository;
  views: SavedViewRepository;
  now?: () => number;
  newId?: () => string;
}

function cleanName(raw: string): string {
  const name = raw.trim();
  if (name === '' || name.length > MAX_VIEW_NAME_LENGTH) {
    throw new ValidationError(
      `View name must be 1-${MAX_VIEW_NAME_LENGTH} characters`
    );
  }
  return name;
}

export class SavedViewService {
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(private readonly deps: SavedViewServiceDeps) {
    this.now = deps.now ?? Date.now;
    this.newId = deps.newId ?? randomUUID;
  }

  list(input: { entity_type: string }): SavedView[] {
    return this.deps.views.listByEntityType(input.entity_type);
  }

  create(input: {
    entity_type: string;
    name: string;
    config: unknown;
  }): SavedView {
    if (input.entity_type !== 'Contact') {
      throw new ValidationError('Only Contact views are supported yet');
    }
    const name = cleanName(input.name);
    const config = this.validConfig(input.entity_type, input.config);
    const id = this.newId();
    this.deps.views.insert({
      id,
      entity_type: input.entity_type,
      name,
      config,
      position: this.deps.views.nextPosition(input.entity_type),
      created_at: this.now(),
    });
    return this.deps.views.findById(id) as SavedView;
  }

  update(input: {
    id: string;
    patch: { name?: string; config?: unknown };
  }): SavedView {
    const existing = this.deps.views.findById(input.id);
    if (!existing?.entity_type) {
      throw new ValidationError('Unknown view', { view_id: input.id });
    }
    const name =
      input.patch.name === undefined ? undefined : cleanName(input.patch.name);
    const config =
      input.patch.config === undefined
        ? undefined
        : this.validConfig(existing.entity_type, input.patch.config);
    this.deps.views.update(input.id, { name, config, updated_at: this.now() });
    return this.deps.views.findById(input.id) as SavedView;
  }

  private validConfig(entity_type: string, raw: unknown): ViewConfig {
    const parsed = ViewConfigSchema.safeParse(raw ?? {});
    if (!parsed.success) throw new ValidationError('Invalid view config');
    compileFilter(parsed.data.filter, {
      entity_type,
      attributes: this.deps.definitions.listByEntityType(entity_type, true),
    });
    return parsed.data;
  }
}
