/**
 * Tests for CompanyExtractionService
 * Story 5.3: Extract Companies from Gmail Data
 */
import { describe, it, expect, vi } from 'vitest';
import { CompanyExtractionService } from '../../../../../src/services/kg/integrations/CompanyExtractionService';

describe('CompanyExtractionService', () => {
  let service: CompanyExtractionService;

  beforeEach(() => {
    service = new CompanyExtractionService();
  });

  describe('extractBaseDomain', () => {
    it('extracts base domain from simple email domains', () => {
      expect(service.extractBaseDomain('acme.com')).toBe('acme.com');
      expect(service.extractBaseDomain('example.org')).toBe('example.org');
    });

    it('strips subdomains to get base domain', () => {
      expect(service.extractBaseDomain('sales.acme.com')).toBe('acme.com');
      expect(service.extractBaseDomain('mail.example.org')).toBe('example.org');
      expect(service.extractBaseDomain('hr.dept.acme.com')).toBe('acme.com');
    });

    it('handles country-code TLDs correctly', () => {
      expect(service.extractBaseDomain('acme.co.uk')).toBe('acme.co.uk');
      expect(service.extractBaseDomain('acme.com.au')).toBe('acme.com.au');
      expect(service.extractBaseDomain('acme.co.jp')).toBe('acme.co.jp');
    });

    it('handles subdomains with country-code TLDs', () => {
      expect(service.extractBaseDomain('mail.acme.co.uk')).toBe('acme.co.uk');
      expect(service.extractBaseDomain('sales.acme.com.au')).toBe('acme.com.au');
    });
  });

  describe('domainToCompanyName', () => {
    it('converts simple domains to proper case company names', () => {
      expect(service.domainToCompanyName('acme.com')).toBe('Acme');
      expect(service.domainToCompanyName('example.org')).toBe('Example');
    });

    it('handles hyphens by converting to spaces', () => {
      expect(service.domainToCompanyName('acme-corp.com')).toBe('Acme Corp');
      expect(service.domainToCompanyName('my-company.org')).toBe('My Company');
    });

    it('handles country-code TLDs', () => {
      expect(service.domainToCompanyName('acme.co.uk')).toBe('Acme');
      expect(service.domainToCompanyName('acme.com.au')).toBe('Acme');
    });

    it('preserves all-uppercase short names (likely abbreviations)', () => {
      expect(service.domainToCompanyName('ibm.com')).toBe('IBM');
      expect(service.domainToCompanyName('aws.com')).toBe('AWS');
      expect(service.domainToCompanyName('sap.com')).toBe('SAP');
    });

    it('handles names starting with numbers', () => {
      expect(service.domainToCompanyName('3m.com')).toBe('3M');
      expect(service.domainToCompanyName('24corp.com')).toBe('24Corp');
    });

    it('returns known company names for mapped domains', () => {
      expect(service.domainToCompanyName('microsoft.com')).toBe('Microsoft');
      expect(service.domainToCompanyName('apple.com')).toBe('Apple');
      expect(service.domainToCompanyName('google.com')).toBe('Google');
      expect(service.domainToCompanyName('amazon.com')).toBe('Amazon');
      expect(service.domainToCompanyName('meta.com')).toBe('Meta');
      expect(service.domainToCompanyName('facebook.com')).toBe('Meta');
    });
  });

  describe('extractCompanyFromEmail', () => {
    it('extracts company from a corporate email', () => {
      const result = service.extractCompanyFromEmail('john@acme.com');
      expect(result).not.toBeNull();
      expect(result!.domain).toBe('acme.com');
      expect(result!.company_name).toBe('Acme');
      expect(result!.confidence).toBeGreaterThan(0);
      expect(result!.source).toBe('domain');
    });

    it('returns null for public email providers', () => {
      expect(service.extractCompanyFromEmail('john@gmail.com')).toBeNull();
      expect(service.extractCompanyFromEmail('jane@yahoo.com')).toBeNull();
      expect(service.extractCompanyFromEmail('bob@hotmail.com')).toBeNull();
      expect(service.extractCompanyFromEmail('alice@outlook.com')).toBeNull();
      expect(service.extractCompanyFromEmail('test@icloud.com')).toBeNull();
      expect(service.extractCompanyFromEmail('user@protonmail.com')).toBeNull();
    });

    it('handles subdomains correctly', () => {
      const result = service.extractCompanyFromEmail('john@sales.acme.com');
      expect(result).not.toBeNull();
      expect(result!.domain).toBe('acme.com');
      expect(result!.company_name).toBe('Acme');
    });

    it('handles country-code TLDs', () => {
      const result = service.extractCompanyFromEmail('john@acme.co.uk');
      expect(result).not.toBeNull();
      expect(result!.domain).toBe('acme.co.uk');
      expect(result!.company_name).toBe('Acme');
    });

    it('handles email with hyphens in domain', () => {
      const result = service.extractCompanyFromEmail('john@acme-corp.com');
      expect(result).not.toBeNull();
      expect(result!.company_name).toBe('Acme Corp');
    });

    it('returns null for invalid email addresses', () => {
      expect(service.extractCompanyFromEmail('')).toBeNull();
      expect(service.extractCompanyFromEmail('invalid')).toBeNull();
      expect(service.extractCompanyFromEmail('no-at-sign')).toBeNull();
    });

    it('assigns high confidence for known company mappings', () => {
      const result = service.extractCompanyFromEmail('john@microsoft.com');
      expect(result).not.toBeNull();
      expect(result!.confidence).toBeGreaterThanOrEqual(0.9);
    });

    it('assigns medium confidence for domain-derived names', () => {
      const result = service.extractCompanyFromEmail('john@some-random-company.com');
      expect(result).not.toBeNull();
      expect(result!.confidence).toBeLessThan(0.9);
      expect(result!.confidence).toBeGreaterThanOrEqual(0.6);
    });
  });

  describe('extractCompaniesFromContacts', () => {
    it('extracts unique companies from a list of contacts', () => {
      const contacts = [
        { email: 'alice@acme.com' },
        { email: 'bob@acme.com' },
        { email: 'carol@example.org' },
        { email: 'dave@gmail.com' },
      ];

      const results = service.extractCompaniesFromContacts(contacts);
      expect(results).toHaveLength(2);

      const domains = results.map((r) => r.domain).sort();
      expect(domains).toEqual(['acme.com', 'example.org']);
    });

    it('deduplicates companies from the same domain', () => {
      const contacts = [
        { email: 'alice@acme.com' },
        { email: 'bob@acme.com' },
        { email: 'carol@sales.acme.com' },
      ];

      const results = service.extractCompaniesFromContacts(contacts);
      expect(results).toHaveLength(1);
      expect(results[0].domain).toBe('acme.com');
    });

    it('filters out all public email providers', () => {
      const contacts = [
        { email: 'alice@gmail.com' },
        { email: 'bob@yahoo.com' },
        { email: 'carol@hotmail.com' },
        { email: 'dave@outlook.com' },
      ];

      const results = service.extractCompaniesFromContacts(contacts);
      expect(results).toHaveLength(0);
    });

    it('handles empty contact list', () => {
      const results = service.extractCompaniesFromContacts([]);
      expect(results).toHaveLength(0);
    });

    it('handles contacts with invalid emails', () => {
      const contacts = [
        { email: '' },
        { email: 'invalid' },
        { email: 'valid@acme.com' },
      ];

      const results = service.extractCompaniesFromContacts(contacts);
      expect(results).toHaveLength(1);
      expect(results[0].domain).toBe('acme.com');
    });
  });

  describe('matchCompanyInKG', () => {
    it('matches company by domain (exact match)', async () => {
      const mockSearchService = {
        findCompanyByDomain: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'company-1', type: 'Company', properties: { name: 'Acme' } },
        }),
        fullTextSearch: vi.fn(),
      };

      const extraction = service.extractCompanyFromEmail('john@acme.com')!;
      const matched = await service.matchCompanyInKG(extraction, mockSearchService);

      expect(matched.matched_company_id).toBe('company-1');
      expect(matched.confidence).toBeGreaterThanOrEqual(0.95);
      expect(mockSearchService.findCompanyByDomain).toHaveBeenCalledWith('acme.com');
    });

    it('falls back to name search when domain match fails', async () => {
      const mockSearchService = {
        findCompanyByDomain: vi.fn().mockResolvedValue({
          success: true,
          data: null,
        }),
        fullTextSearch: vi.fn().mockResolvedValue({
          success: true,
          data: [{ entity: { id: 'company-2', type: 'Company', properties: { name: 'Acme' } } }],
        }),
      };

      const extraction = service.extractCompanyFromEmail('john@acme.com')!;
      const matched = await service.matchCompanyInKG(extraction, mockSearchService);

      expect(matched.matched_company_id).toBe('company-2');
      expect(mockSearchService.fullTextSearch).toHaveBeenCalledWith('Acme', ['Company']);
    });

    it('returns unmatched extraction when no KG match found', async () => {
      const mockSearchService = {
        findCompanyByDomain: vi.fn().mockResolvedValue({
          success: true,
          data: null,
        }),
        fullTextSearch: vi.fn().mockResolvedValue({
          success: true,
          data: [],
        }),
      };

      const extraction = service.extractCompanyFromEmail('john@unknown-corp.com')!;
      const matched = await service.matchCompanyInKG(extraction, mockSearchService);

      expect(matched.matched_company_id).toBeUndefined();
    });

    it('handles search service errors gracefully', async () => {
      const mockSearchService = {
        findCompanyByDomain: vi.fn().mockRejectedValue(new Error('DB error')),
        fullTextSearch: vi.fn(),
      };

      const extraction = service.extractCompanyFromEmail('john@acme.com')!;
      const matched = await service.matchCompanyInKG(extraction, mockSearchService);

      expect(matched.matched_company_id).toBeUndefined();
      expect(matched.domain).toBe('acme.com');
    });

    it('only fuzzy-matches when names are similar', async () => {
      const mockSearchService = {
        findCompanyByDomain: vi.fn().mockResolvedValue({
          success: true,
          data: null,
        }),
        fullTextSearch: vi.fn().mockResolvedValue({
          success: true,
          data: [{ entity: { id: 'company-x', type: 'Company', properties: { name: 'Totally Different Company' } } }],
        }),
      };

      const extraction = service.extractCompanyFromEmail('john@acme.com')!;
      const matched = await service.matchCompanyInKG(extraction, mockSearchService);

      // Should NOT match because "Acme" and "Totally Different Company" are not similar
      expect(matched.matched_company_id).toBeUndefined();
    });
  });
});
