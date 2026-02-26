// tests/unit/electron/linkedinApiServer.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockCreateContact = vi.fn();
const mockSearchByLinkedinUrl = vi.fn();

import {
  handleHealthCheck,
  handleContactImport,
  handleBatchImport,
  handleDuplicateCheck,
  parseJsonBody,
} from '../../../src/electron/linkedinApiServer';

describe('linkedinApiServer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('handleHealthCheck', () => {
    it('returns status ok with version', () => {
      const result = handleHealthCheck();
      expect(result).toEqual({
        status: 'ok',
        version: expect.any(String),
      });
    });
  });

  describe('parseJsonBody', () => {
    it('parses valid JSON from request chunks', async () => {
      const chunks = [Buffer.from('{"first_name"'), Buffer.from(':"John"}')];
      const result = await parseJsonBody(createMockReq(chunks));
      expect(result).toEqual({ first_name: 'John' });
    });

    it('rejects invalid JSON', async () => {
      const chunks = [Buffer.from('not json')];
      await expect(parseJsonBody(createMockReq(chunks))).rejects.toThrow();
    });

    it('rejects body over 1MB', async () => {
      const bigChunk = Buffer.alloc(1024 * 1024 + 1, 'a');
      await expect(parseJsonBody(createMockReq([bigChunk]))).rejects.toThrow(
        'too large'
      );
    });
  });

  describe('handleContactImport', () => {
    it('validates required fields', async () => {
      const result = await handleContactImport(
        {},
        mockCreateContact,
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
    });

    it('calls createContact with valid data', async () => {
      mockCreateContact.mockResolvedValue({
        success: true,
        data: {
          contact: { id: 'uuid-1', entity_type: 'Contact' },
          was_merged: false,
          duplicates_found: [],
          created_relations: [],
          warnings: [],
        },
      });

      const body = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          linkedin_url: 'https://www.linkedin.com/in/johndoe',
          job_title: 'Engineer',
          company: 'Acme',
        },
        duplicate_handling: 'check',
      };

      const result = await handleContactImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);
      expect(result.body.data.is_new).toBe(true);
      expect(mockCreateContact).toHaveBeenCalledWith(
        expect.objectContaining({
          contact_data: expect.objectContaining({
            first_name: 'John',
            last_name: 'Doe',
          }),
        })
      );
    });

    it('returns 500 when createContact fails', async () => {
      mockCreateContact.mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const body = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
        },
        duplicate_handling: 'check',
      };

      const result = await handleContactImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(500);
      expect(result.body.success).toBe(false);
    });

    it('normalizes email strings to objects', async () => {
      mockCreateContact.mockResolvedValue({
        success: true,
        data: {
          contact: { id: 'uuid-2', entity_type: 'Contact' },
          was_merged: false,
          duplicates_found: [],
          created_relations: [],
          warnings: [],
        },
      });

      const body = {
        contact_data: {
          first_name: 'Jane',
          last_name: 'Doe',
          emails: ['jane@example.com'],
        },
        duplicate_handling: 'check',
      };

      const result = await handleContactImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(200);
      expect(mockCreateContact).toHaveBeenCalledWith(
        expect.objectContaining({
          contact_data: expect.objectContaining({
            emails: [{ address: 'jane@example.com', is_primary: false }],
          }),
        })
      );
    });
  });

  describe('handleBatchImport', () => {
    it('validates required fields', async () => {
      const result = await handleBatchImport(
        {},
        mockCreateContact,
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(400);
    });

    it('imports multiple contacts', async () => {
      mockCreateContact.mockResolvedValue({
        success: true,
        data: {
          contact: { id: 'uuid-batch', entity_type: 'Contact' },
          was_merged: false,
          duplicates_found: [],
          created_relations: [],
          warnings: [],
        },
      });

      const body = {
        contacts: [
          { first_name: 'Alice', last_name: 'A' },
          { first_name: 'Bob', last_name: 'B' },
        ],
        duplicate_handling: 'skip',
      };

      const result = await handleBatchImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(200);
      expect(result.body.data.imported).toBe(2);
      expect(result.body.data.results).toHaveLength(2);
    });

    it('handles individual contact failures gracefully', async () => {
      mockCreateContact
        .mockResolvedValueOnce({
          success: true,
          data: {
            contact: { id: 'uuid-ok', entity_type: 'Contact' },
            was_merged: false,
            duplicates_found: [],
          },
        })
        .mockRejectedValueOnce(new Error('DB error'));

      const body = {
        contacts: [
          { first_name: 'Alice', last_name: 'A' },
          { first_name: 'Bob', last_name: 'B' },
        ],
        duplicate_handling: 'skip',
      };

      const result = await handleBatchImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(200);
      expect(result.body.data.imported).toBe(1);
      expect(result.body.data.skipped).toBe(1);
    });
  });

  describe('handleDuplicateCheck', () => {
    it('returns error for empty linkedin_url', async () => {
      const result = await handleDuplicateCheck(
        '',
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(400);
    });

    it('returns exists:true when contact found', async () => {
      mockSearchByLinkedinUrl.mockResolvedValue({
        id: 'uuid-existing',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
        },
      });

      const result = await handleDuplicateCheck(
        'https://www.linkedin.com/in/johndoe',
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(200);
      expect(result.body.exists).toBe(true);
      expect(result.body.contact.id).toBe('uuid-existing');
    });

    it('returns exists:false when no contact found', async () => {
      mockSearchByLinkedinUrl.mockResolvedValue(null);

      const result = await handleDuplicateCheck(
        'https://www.linkedin.com/in/nobody',
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(200);
      expect(result.body.exists).toBe(false);
    });
  });
});

// Helper to create mock IncomingMessage-like object
function createMockReq(chunks: Buffer[]) {
  return {
    on(event: string, cb: (...args: any[]) => void) {
      if (event === 'data') {
        chunks.forEach((chunk) => cb(chunk));
      }
      if (event === 'end') {
        cb();
      }
      if (event === 'error') {
        // no-op
      }
      return this;
    },
  };
}
