// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared kit for the typed-records UI tests (slice 1b): loads the real
 * `records` locale namespace into the test i18n instance, and a fixed set of
 * attribute definitions in the renderer (camelCase) shape.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import i18n from 'i18next';
import type { AttributeDefinitionRecord } from '../../../../src/renderer/src/ipc/operations/recordsOperations';

type Catalog = Record<string, unknown>;

export function loadLocale(locale: 'en' | 'fr'): Catalog {
  return JSON.parse(
    readFileSync(
      join(process.cwd(), `src/renderer/src/i18n/locales/${locale}.json`),
      'utf8'
    )
  );
}

export const EN_RECORDS = loadLocale('en').records as Catalog;

export function installRecordsLocale(): void {
  i18n.addResourceBundle(
    'en',
    'translation',
    { records: EN_RECORDS },
    true,
    true
  );
}

export function enText(
  key: string,
  params: Record<string, unknown> = {}
): string {
  return i18n.t(key, params);
}

export function lookup(catalog: Catalog, key: string): unknown {
  let node: unknown = catalog;
  for (const segment of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as Catalog)[segment];
  }
  return node;
}

const base = {
  targetKind: 'entity',
  entityType: 'Contact',
  listId: null,
  description: null,
  isRequired: 0,
  isArchived: 0,
  config: {},
  createdAt: 1,
  updatedAt: 1,
} as const;

export const TIER: AttributeDefinitionRecord = {
  ...base,
  id: 'tier',
  apiSlug: 'tier',
  title: 'Tier',
  fieldType: 'select',
  position: 0,
  options: [
    {
      id: 'optA',
      attributeId: 'tier',
      title: 'A',
      color: 'green',
      position: 0,
      isArchived: 0,
      createdAt: 1,
    },
    {
      id: 'optB',
      attributeId: 'tier',
      title: 'B',
      color: 'gray',
      position: 1,
      isArchived: 0,
      createdAt: 1,
    },
  ],
};

export const SCORE: AttributeDefinitionRecord = {
  ...base,
  id: 'score',
  apiSlug: 'score',
  title: 'Score',
  fieldType: 'number',
  position: 1,
  options: [],
};

export const NOTES: AttributeDefinitionRecord = {
  ...base,
  id: 'notes',
  apiSlug: 'notes',
  title: 'Notes',
  fieldType: 'text',
  position: 2,
  options: [],
};

export const SINCE: AttributeDefinitionRecord = {
  ...base,
  id: 'since',
  apiSlug: 'since',
  title: 'Since',
  fieldType: 'date',
  position: 3,
  options: [],
};
