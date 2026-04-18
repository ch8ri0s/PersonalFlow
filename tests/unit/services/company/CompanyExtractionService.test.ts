// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for CompanyExtractionService (real implementation, not mock).
 * Existing tests in CompanyExtractionBasicTests.test.ts test a hand-rolled
 * mock, not the actual service class. These tests exercise the real service.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  CompanyExtractionService,
  type ExtractionResult,
  type EmploymentLinkResult,
} from '../../../../src/services/company/CompanyExtractionService';

// Minimal DatabaseService stub — the stub implementation never touches the DB
const mockDb = {} as any;

describe('CompanyExtractionService — real implementation', () => {
  let service: CompanyExtractionService;

  beforeEach(() => {
    service = new CompanyExtractionService(mockDb);
  });

  // ── extractFromEmail ────────────────────────────────────────────────────────

  describe('extractFromEmail', () => {
    it('throws for null input', async () => {
      await expect(service.extractFromEmail(null as any)).rejects.toThrow(
        'Invalid email'
      );
    });

    it('throws for empty string', async () => {
      await expect(service.extractFromEmail('')).rejects.toThrow(
        'Invalid email'
      );
    });

    it('throws when there is no @ character', async () => {
      await expect(service.extractFromEmail('notanemail')).rejects.toThrow(
        'Invalid email format'
      );
    });

    it('returns null for gmail.com (personal provider)', async () => {
      const result = await service.extractFromEmail('user@gmail.com');
      expect(result).toBeNull();
    });

    it('returns null for yahoo.com (personal provider)', async () => {
      const result = await service.extractFromEmail('user@yahoo.com');
      expect(result).toBeNull();
    });

    it('returns null for hotmail.com (personal provider)', async () => {
      const result = await service.extractFromEmail('user@hotmail.com');
      expect(result).toBeNull();
    });

    it('returns null for outlook.com (personal provider)', async () => {
      const result = await service.extractFromEmail('user@outlook.com');
      expect(result).toBeNull();
    });

    it('returns null for icloud.com (personal provider)', async () => {
      const result = await service.extractFromEmail('user@icloud.com');
      expect(result).toBeNull();
    });

    it('extracts company for a simple business domain', async () => {
      const result = (await service.extractFromEmail(
        'user@acme.com'
      )) as ExtractionResult;

      expect(result).not.toBeNull();
      expect(result.company_name).toBe('Acme');
      expect(result.domain).toBe('acme.com');
      expect(result.website).toBe('https://acme.com');
      expect(result.confidence_score).toBeGreaterThan(0);
    });

    it('converts hyphenated domain to title-cased company name', async () => {
      const result = (await service.extractFromEmail(
        'user@tech-corp.com'
      )) as ExtractionResult;

      expect(result).not.toBeNull();
      expect(result.company_name).toBe('Tech Corp');
      expect(result.domain).toBe('tech-corp.com');
    });

    it('returns an ExtractionResult with all required fields', async () => {
      const result = (await service.extractFromEmail(
        'alice@widgets.io'
      )) as ExtractionResult;

      expect(result).toMatchObject({
        company_name: expect.any(String),
        domain: 'widgets.io',
        website: 'https://widgets.io',
        confidence_score: expect.any(Number),
        created_at: expect.any(String),
        updated_at: expect.any(String),
      });
      expect(result.company_id).toMatch(/^company-/);
    });
  });

  // ── extractFromSignature ───────────────────────────────────────────────────

  describe('extractFromSignature', () => {
    it('returns null for null input', async () => {
      const result = await service.extractFromSignature(null as any);
      expect(result).toBeNull();
    });

    it('returns null for empty string', async () => {
      const result = await service.extractFromSignature('');
      expect(result).toBeNull();
    });

    it('returns null for whitespace-only string', async () => {
      const result = await service.extractFromSignature('   ');
      expect(result).toBeNull();
    });

    it('returns an object for a valid signature string', async () => {
      const result = await service.extractFromSignature(
        'John Doe, CTO at Acme'
      );
      expect(result).not.toBeNull();
      expect(typeof result).toBe('object');
    });

    it('stub returns object with all keys but undefined values', async () => {
      const result = await service.extractFromSignature(
        'Jane Smith | VP Sales | WidgetCo | +1-555-000-0000'
      );
      expect(result).toMatchObject({
        company_name: undefined,
        title: undefined,
        phone: undefined,
        website: undefined,
        address: undefined,
      });
    });
  });

  // ── linkContactToCompany ───────────────────────────────────────────────────

  describe('linkContactToCompany', () => {
    it('throws when contactId is empty string', async () => {
      await expect(
        service.linkContactToCompany('', 'company-1')
      ).rejects.toThrow('Contact ID and Company ID are required');
    });

    it('throws when companyId is empty string', async () => {
      await expect(
        service.linkContactToCompany('contact-1', '')
      ).rejects.toThrow('Contact ID and Company ID are required');
    });

    it('throws when contactId is null', async () => {
      await expect(
        service.linkContactToCompany(null as any, 'company-1')
      ).rejects.toThrow('Contact ID and Company ID are required');
    });

    it('throws when companyId is null', async () => {
      await expect(
        service.linkContactToCompany('contact-1', null as any)
      ).rejects.toThrow('Contact ID and Company ID are required');
    });

    it('returns an EmploymentLinkResult with the provided IDs', async () => {
      const result = (await service.linkContactToCompany(
        'contact-1',
        'company-1'
      )) as EmploymentLinkResult;

      expect(result.contact_id).toBe('contact-1');
      expect(result.company_id).toBe('company-1');
      expect(result.employment_id).toMatch(/^employment-/);
    });

    it('defaults is_primary to false and is_current to true', async () => {
      const result = await service.linkContactToCompany('c-1', 'co-1');

      expect(result.is_primary).toBe(false);
      expect(result.is_current).toBe(true);
    });

    it('respects explicit isPrimary and isCurrent options', async () => {
      const result = await service.linkContactToCompany('c-1', 'co-1', {
        isPrimary: true,
        isCurrent: false,
        role: 'CTO',
      });

      expect(result.is_primary).toBe(true);
      expect(result.is_current).toBe(false);
      expect(result.role).toBe('CTO');
    });

    it('generates unique employment IDs across calls', async () => {
      const r1 = await service.linkContactToCompany('c-1', 'co-1');
      const r2 = await service.linkContactToCompany('c-2', 'co-2');

      expect(r1.employment_id).not.toBe(r2.employment_id);
    });
  });
});
