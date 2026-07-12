// tests/integration/linkedinApi.integration.test.ts
import { describe, it, expect } from 'vitest';
import {
  handleHealthCheck,
  handleContactImport,
  handleBatchImport,
  handleDuplicateCheck,
} from '../../src/plugins/linkedin/server/linkedinApiServer';

describe('LinkedIn API Integration', () => {
  const mockCreateContact = async (options: any) => ({
    success: true,
    data: {
      contact: {
        id: 'test-uuid',
        entity_type: 'Contact',
        properties: options.contact_data,
      },
      was_merged: false,
      duplicates_found: [],
      created_relations: [],
      warnings: [],
    },
  });

  const mockSearchByLinkedinUrl = async (_url: string) => null;

  const mockUpdateContact = async (contactId: string, options: any) => ({
    success: true,
    data: { contact: { id: contactId, properties: options.contact_data } },
  });

  describe('single contact import', () => {
    it('creates a contact with all LinkedIn fields', async () => {
      const body = {
        contact_data: {
          first_name: 'Jane',
          last_name: 'Smith',
          job_title: 'Product Manager',
          company: 'Tech Corp',
          linkedin_url: 'https://www.linkedin.com/in/janesmith',
          location: 'New York, NY',
          profile_photo_url: 'https://media.linkedin.com/photo.jpg',
          emails: ['jane@techcorp.com'],
          phones: ['+1-555-0200'],
          tags: ['linkedin-import'],
          source: 'linkedin-extension',
        },
        duplicate_handling: 'check',
      };

      const result = await handleContactImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);
      expect(result.body.data.is_new).toBe(true);
    });

    it('rejects empty first_name', async () => {
      const body = {
        contact_data: { first_name: '', last_name: 'Doe' },
      };
      const result = await handleContactImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
      expect(result.status).toBe(400);
    });

    it('normalizes string emails to objects', async () => {
      let capturedOptions: any = null;
      const capturingCreate = async (options: any) => {
        capturedOptions = options;
        return mockCreateContact(options);
      };

      const body = {
        contact_data: {
          first_name: 'Test',
          last_name: 'User',
          emails: ['test@example.com', 'test2@example.com'],
        },
        duplicate_handling: 'check',
      };

      await handleContactImport(
        body,
        capturingCreate,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );

      expect(capturedOptions.contact_data.emails).toEqual([
        { address: 'test@example.com', is_primary: false },
        { address: 'test2@example.com', is_primary: false },
      ]);
    });

    it('normalizes string phones to objects', async () => {
      let capturedOptions: any = null;
      const capturingCreate = async (options: any) => {
        capturedOptions = options;
        return mockCreateContact(options);
      };

      const body = {
        contact_data: {
          first_name: 'Test',
          last_name: 'User',
          phones: ['+1-555-0100'],
        },
        duplicate_handling: 'check',
      };

      await handleContactImport(
        body,
        capturingCreate,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );

      expect(capturedOptions.contact_data.phones).toEqual([
        { number: '+1-555-0100', is_primary: false },
      ]);
    });

    it('passes duplicate_handling flags correctly for check mode', async () => {
      let capturedOptions: any = null;
      const capturingCreate = async (options: any) => {
        capturedOptions = options;
        return mockCreateContact(options);
      };

      const body = {
        contact_data: { first_name: 'A', last_name: 'B' },
        duplicate_handling: 'check',
      };

      await handleContactImport(
        body,
        capturingCreate,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );

      expect(capturedOptions.auto_deduplicate).toBe(true);
      expect(capturedOptions.skip_deduplication).toBe(false);
    });

    it('passes duplicate_handling flags correctly for create_anyway mode', async () => {
      let capturedOptions: any = null;
      const capturingCreate = async (options: any) => {
        capturedOptions = options;
        return mockCreateContact(options);
      };

      const body = {
        contact_data: { first_name: 'A', last_name: 'B' },
        duplicate_handling: 'create_anyway',
      };

      await handleContactImport(
        body,
        capturingCreate,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );

      expect(capturedOptions.auto_deduplicate).toBe(false);
      expect(capturedOptions.skip_deduplication).toBe(true);
    });
  });

  describe('batch import', () => {
    it('imports multiple contacts', async () => {
      const body = {
        contacts: [
          {
            first_name: 'Alice',
            last_name: 'A',
            linkedin_url: 'https://linkedin.com/in/alice',
          },
          {
            first_name: 'Bob',
            last_name: 'B',
            linkedin_url: 'https://linkedin.com/in/bob',
          },
        ],
        duplicate_handling: 'skip',
      };

      const result = await handleBatchImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
      expect(result.status).toBe(200);
      expect(result.body.data.imported).toBe(2);
    });

    it('rejects empty contacts array', async () => {
      const body = {
        contacts: [],
        duplicate_handling: 'skip',
      };

      const result = await handleBatchImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
      expect(result.status).toBe(400);
    });

    it('handles mixed success and failure', async () => {
      let callCount = 0;
      const mixedCreate = async (options: any) => {
        callCount++;
        if (callCount === 2) {
          throw new Error('Simulated failure');
        }
        return mockCreateContact(options);
      };

      const body = {
        contacts: [
          { first_name: 'A', last_name: 'One' },
          { first_name: 'B', last_name: 'Two' },
          { first_name: 'C', last_name: 'Three' },
        ],
        duplicate_handling: 'skip',
      };

      const result = await handleBatchImport(
        body,
        mixedCreate,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
      expect(result.status).toBe(200);
      expect(result.body.data.imported).toBe(2);
      expect(result.body.data.skipped).toBe(1);
      expect(result.body.data.results).toHaveLength(3);
      expect(result.body.data.results[1].status).toBe('error');
    });
  });

  describe('health check', () => {
    it('returns status ok', () => {
      const result = handleHealthCheck();
      expect(result).toEqual({ status: 'ok' });
    });
  });

  describe('duplicate check', () => {
    it('finds existing contact by LinkedIn URL', async () => {
      const searchWithResult = async (_url: string) => ({
        id: 'existing-uuid',
        properties: { first_name: 'Found', last_name: 'Person' },
      });

      const result = await handleDuplicateCheck(
        'https://www.linkedin.com/in/foundperson',
        searchWithResult
      );
      expect(result.status).toBe(200);
      expect(result.body.exists).toBe(true);
      expect(result.body.contact.id).toBe('existing-uuid');
    });

    it('returns exists:false when not found', async () => {
      const result = await handleDuplicateCheck(
        'https://www.linkedin.com/in/nobody',
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(200);
      expect(result.body.exists).toBe(false);
    });

    it('returns 500 on search error', async () => {
      const failingSearch = async () => {
        throw new Error('DB down');
      };

      const result = await handleDuplicateCheck(
        'https://www.linkedin.com/in/someone',
        failingSearch
      );
      expect(result.status).toBe(500);
      expect(result.body.success).toBe(false);
      expect(result.body.error).toBe('Duplicate check failed');
    });
  });
});
