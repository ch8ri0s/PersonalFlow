// SPDX-License-Identifier: EUPL-1.2
/**
 * CompanyExtractionService - Story 5.3: Extract Companies from Gmail Data
 *
 * Extracts company names from email domains. Uses a public email provider
 * blocklist to filter out non-corporate domains (gmail.com, yahoo.com, etc.).
 *
 * Privacy-first: Only processes email addresses (metadata), never email body.
 */
import { logger } from '../../../utils/logger';
import { isPublicEmailProvider } from '../../../config/publicEmailProviders';
import type { CompanyExtraction } from './CompanyExtractionService.types';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { Entity } from '../EntityService.types';

/**
 * Known company domain-to-name mappings for higher accuracy.
 * These get high confidence scores.
 */
const KNOWN_COMPANIES: Record<string, string> = {
  'microsoft.com': 'Microsoft',
  'apple.com': 'Apple',
  'google.com': 'Google',
  'amazon.com': 'Amazon',
  'meta.com': 'Meta',
  'facebook.com': 'Meta',
  'netflix.com': 'Netflix',
  'salesforce.com': 'Salesforce',
  'oracle.com': 'Oracle',
  'adobe.com': 'Adobe',
  'intel.com': 'Intel',
  'nvidia.com': 'NVIDIA',
  'tesla.com': 'Tesla',
  'uber.com': 'Uber',
  'airbnb.com': 'Airbnb',
  'spotify.com': 'Spotify',
  'twitter.com': 'X',
  'x.com': 'X',
  'linkedin.com': 'LinkedIn',
  'github.com': 'GitHub',
  'stripe.com': 'Stripe',
  'shopify.com': 'Shopify',
  'slack.com': 'Slack',
  'zoom.us': 'Zoom',
  'ibm.com': 'IBM',
  'aws.com': 'AWS',
  'sap.com': 'SAP',
  'cisco.com': 'Cisco',
  'dell.com': 'Dell',
  'hp.com': 'HP',
  'samsung.com': 'Samsung',
  'sony.com': 'Sony',
};

/**
 * Two-part country-code TLD patterns (e.g., .co.uk, .com.au).
 * Used to correctly identify the registrable domain.
 */
const TWO_PART_TLDS = new Set([
  'co.uk',
  'org.uk',
  'ac.uk',
  'gov.uk',
  'net.uk',
  'com.au',
  'net.au',
  'org.au',
  'edu.au',
  'co.jp',
  'or.jp',
  'ne.jp',
  'ac.jp',
  'co.kr',
  'or.kr',
  'ne.kr',
  'co.nz',
  'org.nz',
  'net.nz',
  'co.za',
  'org.za',
  'net.za',
  'com.br',
  'org.br',
  'net.br',
  'com.mx',
  'org.mx',
  'net.mx',
  'com.ar',
  'org.ar',
  'co.in',
  'org.in',
  'net.in',
  'com.cn',
  'org.cn',
  'net.cn',
  'com.tw',
  'org.tw',
  'co.il',
  'org.il',
  'com.sg',
  'org.sg',
  'com.hk',
  'org.hk',
  'co.id',
  'or.id',
  'com.tr',
  'org.tr',
  'com.de',
  'co.th',
  'or.th',
  // Additional common two-part TLDs
  'com.ng',
  'org.ng',
  'com.ua',
  'org.ua',
  'com.vn',
  'org.vn',
  'com.my',
  'org.my',
  'com.pk',
  'org.pk',
  'com.ph',
  'org.ph',
  'com.eg',
  'org.eg',
  'com.co',
  'org.co',
  'com.pe',
  'org.pe',
  'co.ke',
  'or.ke',
  'com.sa',
  'org.sa',
  'com.bd',
  'org.bd',
  'co.tz',
]);

export class CompanyExtractionService {
  /**
   * Extract the registrable base domain from a full domain.
   * Handles subdomains and two-part TLDs.
   *
   * Examples:
   *   sales.acme.com → acme.com
   *   mail.acme.co.uk → acme.co.uk
   *   hr.dept.acme.com → acme.com
   */
  extractBaseDomain(domain: string): string {
    const parts = domain.toLowerCase().split('.');
    if (parts.length <= 2) return domain.toLowerCase();

    // Check for two-part TLDs
    const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
    if (TWO_PART_TLDS.has(lastTwo)) {
      // Base domain is name + two-part TLD (e.g., acme.co.uk)
      if (parts.length >= 3) {
        return `${parts[parts.length - 3]}.${lastTwo}`;
      }
      return domain.toLowerCase();
    }

    // Standard TLD: take last two parts
    return `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
  }

  /**
   * Convert a domain to a human-readable company name.
   *
   * Examples:
   *   acme.com → Acme
   *   acme-corp.com → Acme Corp
   *   ibm.com → IBM
   *   facebook.com → Meta (known mapping)
   */
  domainToCompanyName(domain: string): string {
    const baseDomain = this.extractBaseDomain(domain);

    // Check known company mappings first
    const knownName = KNOWN_COMPANIES[baseDomain];
    if (knownName) return knownName;

    // Extract the name part (before TLD)
    const parts = baseDomain.split('.');
    const namePart = parts[0];

    // Handle hyphens → spaces
    const words = namePart.split('-');

    // If the entire name (no hyphens) is very short (<=2 chars) and all letters,
    // it's likely an abbreviation → uppercase (e.g., hp)
    // Note: 3-letter abbreviations (ibm, aws, sap) are handled by KNOWN_COMPANIES
    if (
      words.length === 1 &&
      namePart.length <= 2 &&
      /^[a-zA-Z]+$/.test(namePart)
    ) {
      return namePart.toUpperCase();
    }

    // If the name is short and contains numbers + letters, likely a brand
    // e.g., "3m" → "3M"
    if (words.length === 1 && namePart.length <= 2 && /\d/.test(namePart)) {
      return namePart.toUpperCase();
    }

    return words
      .map((word) => {
        if (!word) return '';
        // Handle words with leading digits: "24corp" → "24Corp"
        const digitMatch = /^(\d+)(.*)$/.exec(word);
        if (digitMatch) {
          const digits = digitMatch[1];
          const rest = digitMatch[2];
          if (!rest) return digits;
          return (
            digits + rest.charAt(0).toUpperCase() + rest.slice(1).toLowerCase()
          );
        }
        // Standard proper case
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      })
      .join(' ');
  }

  /**
   * Extract company info from a single email address.
   * Returns null if the domain is a public email provider.
   */
  extractCompanyFromEmail(email: string): CompanyExtraction | null {
    if (!email || !email.includes('@')) return null;

    const domainPart = email.split('@')[1];
    if (!domainPart || !domainPart.includes('.')) return null;

    const baseDomain = this.extractBaseDomain(domainPart);

    // Filter out public email providers (AC #4)
    if (isPublicEmailProvider(baseDomain)) return null;

    const companyName = this.domainToCompanyName(baseDomain);

    // Determine confidence based on source
    const isKnown = baseDomain in KNOWN_COMPANIES;
    const confidence = isKnown ? 0.95 : 0.7;

    return {
      domain: baseDomain,
      company_name: companyName,
      confidence,
      source: 'domain',
    };
  }

  /**
   * Extract unique companies from a list of contacts (by email).
   * Deduplicates by base domain.
   */
  extractCompaniesFromContacts(
    contacts: Array<{ email: string }>
  ): CompanyExtraction[] {
    const seen = new Map<string, CompanyExtraction>();

    for (const contact of contacts) {
      const extraction = this.extractCompanyFromEmail(contact.email);
      if (extraction && !seen.has(extraction.domain)) {
        seen.set(extraction.domain, extraction);
      }
    }

    return Array.from(seen.values());
  }

  /**
   * Match an extracted company against existing companies in the Knowledge Graph.
   * Uses domain matching first (exact), then falls back to name fuzzy matching.
   *
   * @param extraction - The extracted company to match
   * @param searchService - A search service with findCompanyByDomain + fullTextSearch
   * @returns The extraction with matched_company_id set if found
   */
  async matchCompanyInKG(
    extraction: CompanyExtraction,
    searchService: {
      findCompanyByDomain: (
        domain: string
      ) => Promise<ServiceResult<Entity | null>>;
      fullTextSearch: (
        query: string,
        entityTypes?: string[]
      ) => Promise<ServiceResult<Array<{ entity: Entity }>>>;
    }
  ): Promise<CompanyExtraction> {
    try {
      // Strategy 1: Exact domain match
      const domainResult = await searchService.findCompanyByDomain(
        extraction.domain
      );
      if (domainResult.success && domainResult.data) {
        return {
          ...extraction,
          matched_company_id: domainResult.data.id,
          confidence: Math.max(extraction.confidence, 0.95),
        };
      }

      // Strategy 2: Fuzzy name search
      const fuzzyMatch = await this.findFuzzyNameMatch(
        extraction,
        searchService
      );
      if (fuzzyMatch) return fuzzyMatch;
    } catch (error) {
      logger.warn('Company matching failed, returning unmatched extraction', {
        domain: extraction.domain,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }

    return extraction;
  }

  /** @internal Fuzzy name matching against existing KG companies */
  private async findFuzzyNameMatch(
    extraction: CompanyExtraction,
    searchService: {
      fullTextSearch: (
        query: string,
        entityTypes?: string[]
      ) => Promise<ServiceResult<Array<{ entity: Entity }>>>;
    }
  ): Promise<CompanyExtraction | null> {
    const nameResult = await searchService.fullTextSearch(
      extraction.company_name,
      ['Company']
    );
    if (
      !nameResult.success ||
      !nameResult.data ||
      nameResult.data.length === 0
    ) {
      return null;
    }

    const bestMatch = nameResult.data[0].entity;
    const matchedName = bestMatch.properties?.name?.toLowerCase() || '';
    const extractedName = extraction.company_name.toLowerCase();

    // Only match if names are very similar (exact or substring with min length guard)
    const MIN_FUZZY_LENGTH = 4;
    const isMatch =
      matchedName === extractedName ||
      (extractedName.length >= MIN_FUZZY_LENGTH &&
        matchedName.includes(extractedName)) ||
      (matchedName.length >= MIN_FUZZY_LENGTH &&
        extractedName.includes(matchedName));

    if (isMatch) {
      return {
        ...extraction,
        matched_company_id: bestMatch.id,
        confidence: Math.max(extraction.confidence, 0.8),
      };
    }

    return null;
  }
}
