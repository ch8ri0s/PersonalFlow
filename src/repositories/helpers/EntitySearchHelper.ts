// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Search Helper
 *
 * Extracted search query building logic from EntityRepository.
 */

import type { EntitySearchOptions } from '../interfaces/IEntityRepository';

export interface SearchQueryResult {
  whereClause: string;
  params: any[];
}

/**
 * Build WHERE conditions for entity search
 */
export function buildSearchConditions(
  options: EntitySearchOptions
): SearchQueryResult {
  const whereConditions: string[] = [];
  const params: any[] = [];

  // Always filter by is_current unless including deleted
  if (!options.include_deleted) {
    whereConditions.push('is_current = 1');
  }

  // Type filtering
  if (options.type) {
    whereConditions.push('type = ?');
    params.push(options.type);
  } else if (options.types && options.types.length > 0) {
    const placeholders = options.types.map(() => '?').join(', ');
    whereConditions.push(`type IN (${placeholders})`);
    params.push(...options.types);
  }

  // Confidence threshold
  if (options.confidence_threshold !== undefined) {
    whereConditions.push('confidence >= ?');
    params.push(options.confidence_threshold);
  }

  // Full-text search on name and properties — escape LIKE wildcards to prevent
  // user input from being treated as SQL pattern metacharacters.
  if (options.query) {
    const escaped_query = options.query
      .replace(/\\/g, '\\\\')
      .replace(/%/g, '\\%')
      .replace(/_/g, '\\_');
    whereConditions.push(
      "(name LIKE ? ESCAPE '\\' OR properties LIKE ? ESCAPE '\\')"
    );
    const searchPattern = `%${escaped_query}%`;
    params.push(searchPattern, searchPattern);
  }

  const whereClause =
    whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';

  return { whereClause, params };
}

/**
 * Build WHERE conditions for property-based search
 */
export function buildPropertyConditions(
  properties: Record<string, any>,
  type?: string
): SearchQueryResult {
  const whereConditions: string[] = ['is_current = 1'];
  const params: any[] = [];

  // Add JSON property conditions
  Object.entries(properties).forEach(([key, value]) => {
    whereConditions.push('JSON_EXTRACT(properties, ?) = ?');
    // Convert boolean to number for SQLite JSON comparison
    const sqlValue = typeof value === 'boolean' ? (value ? 1 : 0) : value;
    params.push(`$.${key}`, sqlValue);
  });

  if (type) {
    whereConditions.push('type = ?');
    params.push(type);
  }

  return {
    whereClause: `WHERE ${whereConditions.join(' AND ')}`,
    params,
  };
}

/**
 * Build WHERE conditions for single property search
 */
export function buildSinglePropertyConditions(
  key: string,
  value: any,
  type?: string
): SearchQueryResult {
  const whereConditions: string[] = [
    'is_current = 1',
    'JSON_EXTRACT(properties, ?) = ?',
  ];
  const params: any[] = [`$.${key}`, value];

  if (type) {
    whereConditions.push('type = ?');
    params.push(type);
  }

  return {
    whereClause: `WHERE ${whereConditions.join(' AND ')}`,
    params,
  };
}
