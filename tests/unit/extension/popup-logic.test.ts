// tests/unit/extension/popup-logic.test.ts
/**
 * Unit tests for the pure "Update Existing" capture-affordance logic
 * extracted to extensions/linkedin/popup/popup-logic.js (Story 50.4).
 *
 * This module has no DOM and no chrome.* dependency, so it runs under
 * the plain `node` vitest project like any other pure-logic unit test.
 */

import { describe, it, expect } from 'vitest';
import {
  computeUpdatePreview,
  normalizeStoredContact,
  matchedDisplayName,
  isCaptureBlocked,
  isFormEdited,
  resolveExtractionSource,
  PREVIEW_FIELDS,
} from '../../../extensions/linkedin/popup/popup-logic.js';

describe('popup-logic', () => {
  describe('computeUpdatePreview', () => {
    it('produces a row when a field actually changes', () => {
      const rows = computeUpdatePreview(
        { first_name: 'Jane', company: 'NewCo' },
        { first_name: 'Jane', company: 'OldCo' }
      );
      expect(rows).toEqual([
        { field: 'company', label: 'Company', from: 'OldCo', to: 'NewCo' },
      ]);
    });

    it('does not produce a row when values are equal case-insensitively and trimmed', () => {
      const rows = computeUpdatePreview(
        { company: '  Acme Corp  ' },
        { company: 'acme corp' }
      );
      expect(rows).toEqual([]);
    });

    it('never produces a row when the incoming value is empty (never-delete)', () => {
      const rows = computeUpdatePreview({ company: '' }, { company: 'Acme' });
      expect(rows).toEqual([]);
    });

    it('produces a row from empty stored value when incoming has content', () => {
      const rows = computeUpdatePreview({ company: 'Acme' }, { company: '' });
      expect(rows).toEqual([
        { field: 'company', label: 'Company', from: '', to: 'Acme' },
      ]);
    });

    it('ignores email/phone keys — they are add-only, not part of PREVIEW_FIELDS', () => {
      expect(PREVIEW_FIELDS.some(([field]) => field === 'email')).toBe(false);
      expect(PREVIEW_FIELDS.some(([field]) => field === 'phone')).toBe(false);

      const rows = computeUpdatePreview(
        { email: 'new@example.com', phone: '555-1234' },
        { email: 'old@example.com', phone: '555-0000' }
      );
      expect(rows).toEqual([]);
    });

    it('never produces a "→ empty" row', () => {
      const rows = computeUpdatePreview(
        { first_name: '', last_name: '' },
        { first_name: 'Jane', last_name: 'Doe' }
      );
      expect(rows.every((r) => r.to !== '')).toBe(true);
      expect(rows).toEqual([]);
    });
  });

  describe('normalizeStoredContact', () => {
    it('returns null when given no contact', () => {
      expect(normalizeStoredContact(null)).toBeNull();
      expect(normalizeStoredContact(undefined)).toBeNull();
    });

    it('passes through a flat /check-style contact unchanged', () => {
      const flat = { id: 'uuid-1', first_name: 'Jane', last_name: 'Doe' };
      expect(normalizeStoredContact(flat)).toBe(flat);
    });

    it('unwraps a full entity via its properties bag', () => {
      const entity = {
        id: 'uuid-1',
        properties: { first_name: 'Jane', last_name: 'Doe' },
      };
      expect(normalizeStoredContact(entity)).toBe(entity.properties);
    });
  });

  describe('matchedDisplayName', () => {
    it('joins first and last name', () => {
      expect(matchedDisplayName({ first_name: 'Jane', last_name: 'Doe' })).toBe(
        'Jane Doe'
      );
    });

    it('falls back to first name only when last name is missing', () => {
      expect(matchedDisplayName({ first_name: 'Jane' })).toBe('Jane');
    });

    it('returns an empty string when there is nothing to show', () => {
      expect(matchedDisplayName({})).toBe('');
      expect(matchedDisplayName(null)).toBe('');
      expect(matchedDisplayName(undefined)).toBe('');
    });
  });

  describe('isCaptureBlocked', () => {
    it('is true for the api-client normalized refusal', () => {
      expect(isCaptureBlocked({ consent_required: true })).toBe(true);
    });

    it('is true for a raw body carrying the wire code', () => {
      expect(isCaptureBlocked({ code: 'consent_required' })).toBe(true);
    });

    it('is false for a successful result', () => {
      expect(isCaptureBlocked({ success: true, data: {} })).toBe(false);
    });

    it('is false for an ordinary failure — those stay retryable', () => {
      expect(isCaptureBlocked({ success: false, error: 'Save failed' })).toBe(
        false
      );
      expect(isCaptureBlocked({ found: false })).toBe(false);
    });

    it('is false for nothing at all', () => {
      expect(isCaptureBlocked(null)).toBe(false);
      expect(isCaptureBlocked(undefined)).toBe(false);
    });
  });

  // Story 57.1 — manual-edit detection + extraction-source resolution
  describe('isFormEdited', () => {
    it('is false when current values equal the originals', () => {
      const values = { first_name: 'Ada', company: 'Analytical' };
      expect(isFormEdited(values, { ...values })).toBe(false);
    });

    it('is true when any single field differs', () => {
      expect(
        isFormEdited(
          { first_name: 'Ada', company: 'NewCo' },
          { first_name: 'Ada', company: 'Analytical' }
        )
      ).toBe(true);
    });

    it('is true when a field is added with content', () => {
      expect(
        isFormEdited({ first_name: 'Ada', phone: '555' }, { first_name: 'Ada' })
      ).toBe(true);
    });

    it('treats an added-then-cleared field as not edited (empty === absent)', () => {
      expect(
        isFormEdited({ first_name: 'Ada', phone: '' }, { first_name: 'Ada' })
      ).toBe(false);
    });

    it('treats missing args as empty objects (not edited)', () => {
      expect(isFormEdited(undefined, undefined)).toBe(false);
      expect(isFormEdited({}, undefined)).toBe(false);
    });
  });

  describe('resolveExtractionSource', () => {
    it('preserves the base tag when the form is unedited (voyager)', () => {
      expect(resolveExtractionSource('voyager', false)).toBe('voyager');
    });

    it('preserves the base tag when the form is unedited (dom)', () => {
      expect(resolveExtractionSource('dom', false)).toBe('dom');
    });

    it("upgrades to 'manual-edit' when the form was edited", () => {
      expect(resolveExtractionSource('voyager', true)).toBe('manual-edit');
      expect(resolveExtractionSource('dom', true)).toBe('manual-edit');
    });

    it('returns null when there is no base provenance, even if edited', () => {
      expect(resolveExtractionSource(null, true)).toBeNull();
      expect(resolveExtractionSource(undefined, true)).toBeNull();
      expect(resolveExtractionSource('bogus', true)).toBeNull();
    });

    it('returns null for an unedited capture with no base provenance', () => {
      expect(resolveExtractionSource(null, false)).toBeNull();
    });
  });
});
