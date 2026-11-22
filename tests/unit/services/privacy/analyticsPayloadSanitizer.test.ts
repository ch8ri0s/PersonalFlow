// SPDX-License-Identifier: EUPL-1.2
/**
 * Guards the promise made by the telemetry consent notice: no personal contact
 * data, names, emails or relationship information ever leaves the app — even
 * when a renderer call site spreads arbitrary metadata into event properties.
 */
import { describe, it, expect } from 'vitest';
import {
  redactPagePath,
  sanitizeAnalyticsProperties,
  SAFE_STRING_PROPERTY_KEYS,
} from '../../../../src/services/kg/privacy/analyticsPayloadSanitizer';

describe('sanitizeAnalyticsProperties', () => {
  it('returns an empty object for missing properties', () => {
    expect(sanitizeAnalyticsProperties()).toEqual({});
    expect(sanitizeAnalyticsProperties(null)).toEqual({});
    expect(sanitizeAnalyticsProperties(undefined)).toEqual({});
  });

  it('keeps numbers, booleans and null regardless of key', () => {
    const result = sanitizeAnalyticsProperties({
      resultsCount: 12,
      searchLength: 4,
      hasChanged: true,
      filtersApplied: false,
      confidence: null,
    });

    expect(result).toEqual({
      resultsCount: 12,
      searchLength: 4,
      hasChanged: true,
      filtersApplied: false,
      confidence: null,
    });
  });

  it('drops free-text strings whose key is not structural', () => {
    const result = sanitizeAnalyticsProperties({
      query: 'Jane Doe',
      searchQuery: 'jane@example.com',
      oldValue: '+41 79 000 00 00',
      newValue: 'CEO at Acme',
      contactId: 'c0ffee00-dead-beef-cafe-000000000000',
      companyId: 'acme-1',
      email: 'jane@example.com',
      filterValue: 'Acme Corp',
      notes: 'met at conference',
    });

    expect(result).toEqual({});
  });

  it('keeps structural strings from the allowlist', () => {
    const result = sanitizeAnalyticsProperties({
      source: 'contact_table',
      fieldName: 'job_title',
      action: 'export',
      direction: 'asc',
      component: 'contact_intelligence_panel',
    });

    expect(result).toEqual({
      source: 'contact_table',
      fieldName: 'job_title',
      action: 'export',
      direction: 'asc',
      component: 'contact_intelligence_panel',
    });
  });

  it('matches allowlisted keys regardless of casing or separators', () => {
    expect(
      sanitizeAnalyticsProperties({
        field_name: 'email',
        FieldName: 'phone',
        'filter-type': 'tag',
      })
    ).toEqual({
      field_name: 'email',
      FieldName: 'phone',
      'filter-type': 'tag',
    });
  });

  it('drops objects, arrays and undefined values', () => {
    const result = sanitizeAnalyticsProperties({
      enhancement_data: { has_linkedin: true },
      sources: ['linkedin', 'wikipedia'],
      missing: undefined,
      duration_ms: 42,
    });

    expect(result).toEqual({ duration_ms: 42 });
  });

  it('does not mutate the input object', () => {
    const input = { query: 'Jane', count: 1 };
    sanitizeAnalyticsProperties(input);
    expect(input).toEqual({ query: 'Jane', count: 1 });
  });

  it('never allowlists a key that carries user content', () => {
    for (const forbidden of [
      'query',
      'searchquery',
      'oldvalue',
      'newvalue',
      'contactid',
      'companyid',
      'entityid',
      'email',
      'name',
      'filtervalue',
    ]) {
      expect(SAFE_STRING_PROPERTY_KEYS.has(forbidden)).toBe(false);
    }
  });
});

describe('redactPagePath', () => {
  it('replaces UUID segments with :id', () => {
    expect(
      redactPagePath('/contacts/c0ffee00-dead-beef-cafe-000000000000')
    ).toBe('/contacts/:id');
  });

  it('replaces long hex and numeric segments', () => {
    expect(redactPagePath('/companies/0123456789abcdef')).toBe(
      '/companies/:id'
    );
    expect(redactPagePath('/contacts/12345/edit')).toBe('/contacts/:id/edit');
  });

  it('leaves plain routes untouched', () => {
    expect(redactPagePath('/settings/privacy')).toBe('/settings/privacy');
    expect(redactPagePath('/')).toBe('/');
  });

  it('adds a leading slash so legacy bare names aggregate with routes', () => {
    expect(redactPagePath('contacts')).toBe('/contacts');
    expect(redactPagePath('')).toBe('/');
  });
});
