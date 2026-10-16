// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  mapSourceToConnector,
  buildCreateSourceRecordInput,
  buildManualSourceRecordInput,
} from '../../../../../../src/services/kg/workflows/contactWorkflow/sourceRecordTap';

describe('sourceRecordTap', () => {
  describe('mapSourceToConnector', () => {
    it('maps linkedin -> linkedin', () => {
      expect(mapSourceToConnector('linkedin')).toBe('linkedin');
    });

    it('maps gmail -> gmail', () => {
      expect(mapSourceToConnector('gmail')).toBe('gmail');
    });

    it('maps apple_contacts -> apple', () => {
      expect(mapSourceToConnector('apple_contacts')).toBe('apple');
    });

    it('maps apple -> apple', () => {
      expect(mapSourceToConnector('apple')).toBe('apple');
    });

    it('maps manual -> manual', () => {
      expect(mapSourceToConnector('manual')).toBe('manual');
    });

    // Story 54.2: Outlook v1 is read-only — its raw records come from the
    // Graph delta sync alone, never from a KG create/edit tap.
    it.each(['outlook', 'Outlook', ' OUTLOOK '])(
      'maps the sync-owned connector %j -> null',
      (source) => {
        expect(mapSourceToConnector(source)).toBeNull();
      }
    );

    it('maps an unrecognized source (csv) -> null', () => {
      expect(mapSourceToConnector('csv')).toBeNull();
    });

    it('maps undefined -> null', () => {
      expect(mapSourceToConnector(undefined)).toBeNull();
    });

    it('maps null -> null', () => {
      expect(mapSourceToConnector(null)).toBeNull();
    });

    it('maps empty string -> null', () => {
      expect(mapSourceToConnector('')).toBeNull();
    });
  });

  describe('buildCreateSourceRecordInput', () => {
    const observedAt = 1_700_000_000_000;

    it('never builds an outlook record for a contact created with source outlook (Story 54.2)', () => {
      const result = buildCreateSourceRecordInput(
        'entity-1',
        { source: 'outlook', first_name: 'Ada', email: 'ada@contoso.com' },
        observedAt
      );
      expect(result).toBeNull();
    });

    it('returns null when source does not map to a known connector', () => {
      const result = buildCreateSourceRecordInput(
        'entity-1',
        { source: 'csv', first_name: 'Jane' },
        observedAt
      );
      expect(result).toBeNull();
    });

    it('uses linkedin_url as remoteId for linkedin source', () => {
      const contactData = {
        source: 'linkedin',
        linkedin_url: 'https://linkedin.com/in/jane',
        first_name: 'Jane',
      };
      const result = buildCreateSourceRecordInput(
        'entity-1',
        contactData,
        observedAt
      );
      expect(result).not.toBeNull();
      expect(result!.connector).toBe('linkedin');
      expect(result!.input.remoteId).toBe('https://linkedin.com/in/jane');
    });

    it('falls back to entityId when linkedin_url is missing', () => {
      const contactData = { source: 'linkedin', first_name: 'Jane' };
      const result = buildCreateSourceRecordInput(
        'entity-1',
        contactData,
        observedAt
      );
      expect(result!.input.remoteId).toBe('entity-1');
    });

    it('uses email as remoteId for gmail source, falling back to entityId', () => {
      const withEmail = buildCreateSourceRecordInput(
        'entity-2',
        { source: 'gmail', email: 'jane@example.com' },
        observedAt
      );
      expect(withEmail!.connector).toBe('gmail');
      expect(withEmail!.input.remoteId).toBe('jane@example.com');

      const withoutEmail = buildCreateSourceRecordInput(
        'entity-2',
        { source: 'gmail' },
        observedAt
      );
      expect(withoutEmail!.input.remoteId).toBe('entity-2');
    });

    it('sets payload to the exact contactData reference', () => {
      const contactData = { source: 'linkedin', first_name: 'Jane' };
      const result = buildCreateSourceRecordInput(
        'entity-1',
        contactData,
        observedAt
      );
      expect(result!.input.payload).toBe(contactData);
    });

    it('sets provenance.source to the resolved connector and method to create', () => {
      const result = buildCreateSourceRecordInput(
        'entity-1',
        { source: 'linkedin' },
        observedAt
      );
      expect(result!.input.provenance).toMatchObject({
        source: 'linkedin',
        method: 'create',
        observed_at: observedAt,
      });
    });

    it('sets entityId and observedAt on the built input', () => {
      const result = buildCreateSourceRecordInput(
        'entity-9',
        { source: 'manual' },
        observedAt
      );
      expect(result!.connector).toBe('manual');
      expect(result!.input.entityId).toBe('entity-9');
      expect(result!.input.remoteId).toBe('entity-9');
      expect(result!.input.observedAt).toBe(observedAt);
    });
  });

  describe('buildManualSourceRecordInput', () => {
    it('builds an input with connector manual and remoteId === entityId', () => {
      const observedAt = 1_700_000_000_000;
      const payload = { first_name: 'Jane', last_name: 'Doe' };
      const input = buildManualSourceRecordInput(
        'entity-42',
        payload,
        observedAt
      );

      expect(input.connector).toBe('manual');
      expect(input.entityId).toBe('entity-42');
      expect(input.remoteId).toBe('entity-42');
      expect(input.payload).toBe(payload);
      expect(input.provenance).toMatchObject({
        source: 'manual',
        method: 'manual-edit',
        observed_at: observedAt,
      });
      expect(input.observedAt).toBe(observedAt);
    });
  });
});
