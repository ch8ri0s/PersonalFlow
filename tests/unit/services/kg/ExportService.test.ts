/**
 * ExportService Unit Tests
 * Story 6-7: Export Contact Graph
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'fs';
import { ExportService } from '../../../../src/services/kg/export/ExportService';
import type { DatabaseService } from '../../../../src/types/services';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock fs.promises.writeFile (ExportService uses fsPromises.writeFile)
vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  return {
    ...actual,
    default: {
      ...actual,
      promises: {
        ...actual.promises,
        writeFile: vi.fn(),
      },
    },
    promises: {
      ...actual.promises,
      writeFile: vi.fn(),
    },
  };
});

function createMockContact(id: string, firstName: string, lastName: string) {
  return {
    id,
    type: 'Contact',
    name: `${firstName} ${lastName}`,
    properties: {
      first_name: firstName,
      last_name: lastName,
      bio: 'Software engineer',
    },
    is_current: 1,
    confidence: 1.0,
    created_at: '2026-02-16T10:00:00.000Z',
    updated_at: '2026-02-16T12:00:00.000Z',
  };
}

function createMockEmail(id: string, email: string) {
  return {
    id,
    type: 'Email',
    name: email,
    properties: { value: email, type: 'work' },
    is_current: 1,
  };
}

function createMockPhone(id: string, phone: string) {
  return {
    id,
    type: 'Phone',
    name: phone,
    properties: { value: phone, type: 'mobile' },
    is_current: 1,
  };
}

function createMockCompany(id: string, name: string) {
  return {
    id,
    type: 'Company',
    name,
    properties: { name },
    is_current: 1,
  };
}

describe('ExportService', () => {
  let exportService: ExportService;
  let mockDb: DatabaseService;
  let mockEntityService: any;
  let mockRelationshipService: any;

  const contact1 = createMockContact('c1', 'John', 'Doe');
  const contact2 = createMockContact('c2', 'Jane', 'Smith');
  const email1 = createMockEmail('e1', 'john@example.com');
  const phone1 = createMockPhone('p1', '+1234567890');
  const company1 = createMockCompany('co1', 'Acme Corp');

  beforeEach(() => {
    vi.clearAllMocks();

    const allEntities: Record<string, any> = {
      c1: contact1,
      c2: contact2,
      e1: email1,
      p1: phone1,
      co1: company1,
    };

    mockEntityService = {
      batchGet: vi.fn().mockImplementation(async (ids: string[]) => {
        const results = ids
          .map((id: string) => allEntities[id])
          .filter(Boolean);
        return { success: true, data: results };
      }),
      queryEntities: vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [contact1, contact2], total: 2 },
      }),
    };

    mockRelationshipService = {
      getBatchRelationships: vi
        .fn()
        .mockImplementation(async (entityIds: string[]) => {
          const relationsMap: Record<string, any[]> = {};
          for (const entityId of entityIds) {
            if (entityId === 'c1') {
              relationsMap[entityId] = [
                {
                  id: 'r1',
                  from_entity_id: 'c1',
                  to_entity_id: 'e1',
                  relation_type: 'has_email',
                  is_current: true,
                },
                {
                  id: 'r2',
                  from_entity_id: 'c1',
                  to_entity_id: 'p1',
                  relation_type: 'has_phone',
                  is_current: true,
                },
                {
                  id: 'r3',
                  from_entity_id: 'c1',
                  to_entity_id: 'co1',
                  relation_type: 'works_at',
                  is_current: true,
                  properties: { job_title: 'Engineer' },
                },
              ];
            } else {
              relationsMap[entityId] = [];
            }
          }
          return { success: true, data: relationsMap };
        }),
    };

    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
      db: {
        prepare: vi.fn().mockReturnValue({
          all: vi.fn().mockReturnValue([{ id: 'c1' }, { id: 'c2' }]),
        }),
      },
    } as any;

    exportService = new ExportService(
      mockDb,
      mockEntityService,
      mockRelationshipService
    );
  });

  describe('getExportableFields', () => {
    it('should return all available exportable fields', () => {
      const fields = exportService.getExportableFields();

      expect(fields).toHaveLength(10);
      expect(fields.map((f) => f.key)).toContain('first_name');
      expect(fields.map((f) => f.key)).toContain('last_name');
      expect(fields.map((f) => f.key)).toContain('email');
      expect(fields.map((f) => f.key)).toContain('phone');
      expect(fields.map((f) => f.key)).toContain('company');
      expect(fields.map((f) => f.key)).toContain('job_title');
    });

    it('should categorize fields correctly', () => {
      const fields = exportService.getExportableFields();

      const basic = fields.filter((f) => f.category === 'basic');
      const contact = fields.filter((f) => f.category === 'contact');
      const employment = fields.filter((f) => f.category === 'employment');
      const metadata = fields.filter((f) => f.category === 'metadata');

      expect(basic.length).toBeGreaterThan(0);
      expect(contact.length).toBeGreaterThan(0);
      expect(employment.length).toBeGreaterThan(0);
      expect(metadata.length).toBeGreaterThan(0);
    });
  });

  describe('exportToVCard', () => {
    it('should export contacts to vCard 4.0 format', async () => {
      const result = await exportService.exportToVCard(
        ['c1'],
        '/tmp/export.vcf'
      );

      expect(result.success).toBe(true);
      expect(result.data?.count).toBe(1);
      expect(result.data?.path).toBe('/tmp/export.vcf');

      const writeCall = vi.mocked(fs.promises.writeFile).mock.calls[0];
      const content = writeCall[1] as string;

      expect(content).toContain('BEGIN:VCARD');
      expect(content).toContain('VERSION:4.0');
      expect(content).toContain('FN:John Doe');
      expect(content).toContain('N:Doe;John;;;');
      expect(content).toContain('END:VCARD');
    });

    it('should include email addresses in vCard', async () => {
      await exportService.exportToVCard(['c1'], '/tmp/export.vcf');

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      expect(content).toContain('EMAIL;TYPE=WORK:john@example.com');
    });

    it('should include phone numbers in vCard', async () => {
      await exportService.exportToVCard(['c1'], '/tmp/export.vcf');

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      expect(content).toContain('TEL;TYPE=MOBILE:+1234567890');
    });

    it('should include organization and title in vCard', async () => {
      await exportService.exportToVCard(['c1'], '/tmp/export.vcf');

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      expect(content).toContain('ORG:Acme Corp');
      expect(content).toContain('TITLE:Engineer');
    });

    it('should include bio as NOTE in vCard', async () => {
      await exportService.exportToVCard(['c1'], '/tmp/export.vcf');

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      expect(content).toContain('NOTE:Software engineer');
    });

    it('should include REV timestamp in vCard', async () => {
      await exportService.exportToVCard(['c1'], '/tmp/export.vcf');

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      expect(content).toMatch(/REV:\d{8}T\d{6}Z/);
    });

    it('should export multiple contacts', async () => {
      const result = await exportService.exportToVCard(
        ['c1', 'c2'],
        '/tmp/export.vcf'
      );

      expect(result.success).toBe(true);
      expect(result.data?.count).toBe(2);

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      const vcardCount = (content.match(/BEGIN:VCARD/g) || []).length;
      expect(vcardCount).toBe(2);
    });

    it('should escape special characters in vCard values', async () => {
      const specialContact = {
        ...contact1,
        properties: {
          first_name: 'John, Jr.',
          last_name: 'Doe;Smith',
          bio: 'Line1\nLine2',
        },
      };
      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [specialContact],
      });
      mockRelationshipService.getBatchRelationships.mockResolvedValue({
        success: true,
        data: { c1: [] },
      });

      await exportService.exportToVCard(['c1'], '/tmp/export.vcf');

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      expect(content).toContain('FN:John\\, Jr. Doe\\;Smith');
      expect(content).toContain('NOTE:Line1\\nLine2');
    });

    it('should call progress callback during export', async () => {
      const onProgress = vi.fn();
      await exportService.exportToVCard(['c1'], '/tmp/export.vcf', onProgress);

      expect(onProgress).toHaveBeenCalled();
      const lastCall =
        onProgress.mock.calls[onProgress.mock.calls.length - 1][0];
      expect(lastCall.percentage).toBe(100);
    });

    it('should handle contact with no relations gracefully', async () => {
      mockRelationshipService.getBatchRelationships.mockResolvedValue({
        success: true,
        data: { c2: [] },
      });

      const result = await exportService.exportToVCard(
        ['c2'],
        '/tmp/export.vcf'
      );

      expect(result.success).toBe(true);
      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      expect(content).toContain('FN:Jane Smith');
      expect(content).not.toContain('EMAIL');
      expect(content).not.toContain('TEL');
    });
  });

  describe('exportToCsv', () => {
    it('should export contacts to CSV with selected fields', async () => {
      const result = await exportService.exportToCsv(
        ['c1'],
        ['first_name', 'last_name', 'email'],
        '/tmp/export.csv'
      );

      expect(result.success).toBe(true);
      expect(result.data?.count).toBe(1);
      expect(result.data?.path).toBe('/tmp/export.csv');
    });

    it('should include proper CSV headers', async () => {
      await exportService.exportToCsv(
        ['c1'],
        ['first_name', 'last_name', 'email'],
        '/tmp/export.csv'
      );

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      // Strip the UTF-8 BOM (10.2 AC #7) and split on CRLF since CSV
      // output uses \r\n line endings per RFC 4180.
      const headerLine = content.replace(/^\uFEFF/, '').split('\r\n')[0];
      expect(headerLine).toBe('First Name,Last Name,Email');
    });

    it('should include contact data rows', async () => {
      await exportService.exportToCsv(
        ['c1'],
        ['first_name', 'last_name', 'email'],
        '/tmp/export.csv'
      );

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      const lines = content.split('\n');
      expect(lines.length).toBe(2); // header + 1 data row
      expect(lines[1]).toContain('John');
      expect(lines[1]).toContain('Doe');
      expect(lines[1]).toContain('john@example.com');
    });

    it('should handle multiple emails joined with semicolon', async () => {
      const email2 = createMockEmail('e2', 'john2@example.com');
      mockRelationshipService.getBatchRelationships.mockResolvedValue({
        success: true,
        data: {
          c1: [
            {
              id: 'r1',
              from_entity_id: 'c1',
              to_entity_id: 'e1',
              relation_type: 'has_email',
              is_current: true,
            },
            {
              id: 'r2',
              from_entity_id: 'c1',
              to_entity_id: 'e2',
              relation_type: 'has_email',
              is_current: true,
            },
          ],
        },
      });
      mockEntityService.batchGet.mockImplementation(async (ids: string[]) => {
        const entities: Record<string, any> = {
          c1: contact1,
          e1: email1,
          e2: email2,
        };
        return {
          success: true,
          data: ids.map((id: string) => entities[id]).filter(Boolean),
        };
      });

      await exportService.exportToCsv(['c1'], ['email'], '/tmp/export.csv');

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      const dataLine = content.split('\n')[1];
      expect(dataLine).toContain('john@example.com; john2@example.com');
    });

    it('should include company and job title fields', async () => {
      await exportService.exportToCsv(
        ['c1'],
        ['company', 'job_title'],
        '/tmp/export.csv'
      );

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      const dataLine = content.split('\n')[1];
      expect(dataLine).toContain('Acme Corp');
      expect(dataLine).toContain('Engineer');
    });

    it('reads the canonical works_at title key (with legacy fallbacks) and properties-based currency', async () => {
      const company2 = createMockCompany('co2', 'Old Corp');
      mockEntityService.batchGet.mockImplementation(async (ids: string[]) => {
        const entities: Record<string, any> = {
          c1: contact1,
          co1: company1,
          co2: company2,
        };
        return {
          success: true,
          data: ids.map((id: string) => entities[id]).filter(Boolean),
        };
      });
      mockRelationshipService.getBatchRelationships.mockResolvedValue({
        success: true,
        data: {
          c1: [
            {
              id: 'r-past',
              from_entity_id: 'c1',
              to_entity_id: 'co2',
              relation_type: 'works_at',
              // Row flag TRUE (not soft-deleted) but employment currency
              // FALSE in properties: must NOT export as current company.
              is_current: true,
              properties: { title: 'Old Role', is_current: false },
            },
            {
              id: 'r-current',
              from_entity_id: 'c1',
              to_entity_id: 'co1',
              relation_type: 'works_at',
              is_current: true,
              // Canonical writer shape: title + properties.is_current, plus a
              // stale legacy key that must LOSE to the canonical `title`.
              properties: {
                title: 'Chief Rocketeer',
                job_title: 'Stale Legacy Title',
                is_current: true,
              },
            },
          ],
        },
      });

      await exportService.exportToCsv(
        ['c1'],
        ['company', 'job_title'],
        '/tmp/export.csv'
      );

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      const dataLine = content.split('\n')[1];
      expect(dataLine).toContain('Acme Corp');
      expect(dataLine).toContain('Chief Rocketeer');
      expect(dataLine).not.toContain('Old Corp');
      expect(dataLine).not.toContain('Stale Legacy Title');
    });

    it('falls back to legacy position key and empty canonical title falls through', async () => {
      mockRelationshipService.getBatchRelationships.mockResolvedValue({
        success: true,
        data: {
          c1: [
            {
              id: 'r3',
              from_entity_id: 'c1',
              to_entity_id: 'co1',
              relation_type: 'works_at',
              is_current: true,
              // Canonical writer stores '' when no title given; legacy row
              // carries `position` — the empty string must fall through.
              properties: { title: '', position: 'CTO', is_current: true },
            },
          ],
        },
      });

      await exportService.exportToCsv(['c1'], ['job_title'], '/tmp/export.csv');

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      expect(content.split('\n')[1]).toContain('CTO');
    });

    it('exports past-only employment as empty company (vCard emits no ORG line)', async () => {
      mockRelationshipService.getBatchRelationships.mockResolvedValue({
        success: true,
        data: {
          c1: [
            {
              id: 'r-past',
              from_entity_id: 'c1',
              to_entity_id: 'co1',
              relation_type: 'works_at',
              is_current: true,
              properties: {
                title: 'Former Analyst',
                is_current: false,
                end_date: '2022-06-30',
              },
            },
          ],
        },
      });

      await exportService.exportToCsv(
        ['c1'],
        ['first_name', 'company', 'job_title'],
        '/tmp/export.csv'
      );
      const csvContent = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      const dataLine = csvContent.replace(/^\uFEFF/, '').split('\r\n')[1];
      expect(dataLine).toBe('John,,');

      vi.mocked(fs.promises.writeFile).mockClear();
      await exportService.exportToVCard(['c1'], '/tmp/export.vcf');
      const vcfContent = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      expect(vcfContent).not.toContain('ORG:');
      expect(vcfContent).not.toContain('TITLE:');
    });

    it('should escape CSV values with commas', async () => {
      const commaContact = {
        ...contact1,
        properties: { first_name: 'John, Jr.', last_name: 'Doe', bio: '' },
      };
      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [commaContact],
      });
      mockRelationshipService.getBatchRelationships.mockResolvedValue({
        success: true,
        data: { c1: [] },
      });

      await exportService.exportToCsv(
        ['c1'],
        ['first_name'],
        '/tmp/export.csv'
      );

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      const dataLine = content.split('\n')[1];
      expect(dataLine).toBe('"John, Jr."');
    });

    it('should protect against CSV formula injection', async () => {
      const formulaContact = {
        ...contact1,
        properties: {
          first_name: '=1+1',
          last_name: '@SUM(A1:A10)',
          bio: '+cmd|/c calc',
        },
      };
      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [formulaContact],
      });
      mockRelationshipService.getBatchRelationships.mockResolvedValue({
        success: true,
        data: { c1: [] },
      });

      await exportService.exportToCsv(
        ['c1'],
        ['first_name', 'last_name', 'bio'],
        '/tmp/export.csv'
      );

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      const dataLine = content.split('\n')[1];
      expect(dataLine).toContain("'=1+1");
      expect(dataLine).toContain("'@SUM(A1:A10)");
      expect(dataLine).toContain("'+cmd|/c calc");
    });

    it('should fail with error when no valid fields selected', async () => {
      const result = await exportService.exportToCsv(
        ['c1'],
        ['invalid_field'],
        '/tmp/export.csv'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('No valid fields selected');
    });

    it('should export multiple contacts', async () => {
      const result = await exportService.exportToCsv(
        ['c1', 'c2'],
        ['first_name', 'last_name'],
        '/tmp/export.csv'
      );

      expect(result.success).toBe(true);
      expect(result.data?.count).toBe(2);

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      const lines = content.split('\n');
      expect(lines.length).toBe(3); // header + 2 data rows
    });
  });

  describe('progress callback', () => {
    it('should report progress phases during vCard export', async () => {
      const progressUpdates: any[] = [];
      const onProgress = vi.fn((p) => progressUpdates.push({ ...p }));

      await exportService.exportToVCard(['c1'], '/tmp/export.vcf', onProgress);

      expect(onProgress).toHaveBeenCalled();
      const phases = progressUpdates.map((p) => p.phase);
      expect(phases).toContain('fetching');
      expect(phases).toContain('writing');
    });

    it('should report progress phases during CSV export', async () => {
      const progressUpdates: any[] = [];
      const onProgress = vi.fn((p) => progressUpdates.push({ ...p }));

      await exportService.exportToCsv(
        ['c1'],
        ['first_name'],
        '/tmp/export.csv',
        onProgress
      );

      expect(onProgress).toHaveBeenCalled();
      const phases = progressUpdates.map((p) => p.phase);
      expect(phases).toContain('fetching');
      expect(phases).toContain('writing');
    });
  });

  describe('vCard field mapping', () => {
    it('should handle contact with only first name', async () => {
      const firstNameOnly = {
        ...contact1,
        properties: { first_name: 'John', last_name: '', bio: '' },
      };
      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [firstNameOnly],
      });
      mockRelationshipService.getBatchRelationships.mockResolvedValue({
        success: true,
        data: { c1: [] },
      });

      await exportService.exportToVCard(['c1'], '/tmp/export.vcf');

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      expect(content).toContain('FN:John');
      expect(content).toContain('N:;John;;;');
    });

    it('should handle contact with no name', async () => {
      const noNameContact = {
        ...contact1,
        properties: { first_name: '', last_name: '', bio: '' },
      };
      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [noNameContact],
      });
      mockRelationshipService.getBatchRelationships.mockResolvedValue({
        success: true,
        data: { c1: [] },
      });

      await exportService.exportToVCard(['c1'], '/tmp/export.vcf');

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      expect(content).toContain('FN:Unknown');
    });
  });

  describe('export all contacts (empty contactIds)', () => {
    // Mock entityService.queryEntities for "export all" tests
    beforeEach(() => {
      mockEntityService.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: {
          entities: [{ id: 'c1' }, { id: 'c2' }],
          total: 2,
          limit: 100000,
          offset: 0,
        },
      });
    });

    it('should export all contacts when contactIds is empty', async () => {
      const result = await exportService.exportToVCard([], '/tmp/export.vcf');

      expect(result.success).toBe(true);
      expect(result.data?.count).toBe(2);
      expect(mockEntityService.queryEntities).toHaveBeenCalledWith(
        { type: 'Contact' },
        { limit: 100000 }
      );
    });

    it('should export all contacts to CSV when contactIds is empty', async () => {
      const result = await exportService.exportToCsv(
        [],
        ['first_name', 'last_name'],
        '/tmp/export.csv'
      );

      expect(result.success).toBe(true);
      expect(result.data?.count).toBe(2);

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      const lines = content.split('\n');
      expect(lines.length).toBe(3); // header + 2 data rows
    });

    it('should export only 1 contact when specific contactId is provided', async () => {
      const result = await exportService.exportToVCard(
        ['c1'],
        '/tmp/export.vcf'
      );

      expect(result.success).toBe(true);
      expect(result.data?.count).toBe(1);

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      const vcardCount = (content.match(/BEGIN:VCARD/g) || []).length;
      expect(vcardCount).toBe(1);
    });

    it('should export only 1 contact to CSV when specific contactId is provided', async () => {
      const result = await exportService.exportToCsv(
        ['c1'],
        ['first_name', 'last_name'],
        '/tmp/export.csv'
      );

      expect(result.success).toBe(true);
      expect(result.data?.count).toBe(1);

      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      const lines = content.split('\n');
      expect(lines.length).toBe(2); // header + 1 data row
    });
  });

  describe('error handling', () => {
    // Story 10.2 P6: empty exports are rejected rather than silently
    // producing a zero-row file, so the UI can show a real error state.
    it('should reject export when contactIds resolve to zero contacts', async () => {
      mockEntityService.batchGet.mockResolvedValue({ success: true, data: [] });

      const result = await exportService.exportToVCard(
        ['nonexistent'],
        '/tmp/export.vcf'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('No contacts found to export');
    });

    it('should reject export when batch returns only non-Contact entities', async () => {
      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [{ ...contact1, type: 'Company' }],
      });

      const result = await exportService.exportToVCard(
        ['c1'],
        '/tmp/export.vcf'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('No contacts found to export');
    });

    it('should reject export when entity service fails', async () => {
      mockEntityService.batchGet.mockResolvedValue({
        success: false,
        error: 'DB error',
      });

      const result = await exportService.exportToVCard(
        ['c1'],
        '/tmp/export.vcf'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('No contacts found to export');
    });

    it('should handle relationship service failure gracefully', async () => {
      mockRelationshipService.getBatchRelationships.mockResolvedValue({
        success: false,
        error: 'Relations error',
      });

      const result = await exportService.exportToVCard(
        ['c1'],
        '/tmp/export.vcf'
      );

      expect(result.success).toBe(true);
      const content = vi.mocked(fs.promises.writeFile).mock
        .calls[0][1] as string;
      expect(content).toContain('FN:John Doe');
      // No email/phone since relations failed
      expect(content).not.toContain('EMAIL');
    });
  });
});
