// SPDX-License-Identifier: EUPL-1.2
import { logger } from './logger';
import { companyClient } from '../ipc/clients';
import type {
  CompanyOption,
  CompanySearchResult,
} from '../../../types/company.types';

/**
 * Utility functions for company autocomplete functionality
 */

/**
 * Search for companies with autocomplete
 */
export async function searchCompanies(
  query: string,
  limit: number = 10
): Promise<CompanySearchResult> {
  try {
    if (query.trim().length < 2) {
      return {
        companies: [],
        hasMore: false,
        totalCount: 0,
      };
    }

    logger.debug('Searching companies', { query, limit });

    const result = await companyClient.search({ query, limit });

    if (!result.success || !result.data) {
      return { companies: [], hasMore: false, totalCount: 0 };
    }

    logger.debug('Company search completed', {
      query,
      resultCount: result.data.companies?.length ?? 0,
      hasMore: result.data.hasMore,
    });

    return result.data;
  } catch (error) {
    logger.error('Failed to search companies', {
      error: error instanceof Error ? error.message : 'Unknown error',
      query,
    });

    return {
      companies: [],
      hasMore: false,
      totalCount: 0,
    };
  }
}

/**
 * Extract company name from email domain
 */
export function extractCompanyFromDomain(email: string): string {
  try {
    if (!email || !email.includes('@')) return '';

    const domain = email.split('@')[1]?.toLowerCase();

    // Require a proper domain with at least one dot (e.g. "company.com")
    // to avoid extracting garbage from partially-typed emails like "user@s"
    if (!domain || !domain.includes('.')) return '';

    // Skip common email providers
    const commonProviders = [
      'gmail.com',
      'yahoo.com',
      'hotmail.com',
      'outlook.com',
      'icloud.com',
      'aol.com',
      'live.com',
      'msn.com',
      'comcast.net',
      'verizon.net',
      'att.net',
    ];

    if (commonProviders.includes(domain)) {
      return '';
    }

    // Strip TLD(s) from domain to extract the company name
    // e.g. "softcom.pro" → "softcom", "company.co.uk" → "company"
    const parts = domain.split('.');
    // Remove known compound TLDs first (co.uk, com.au, etc.), then single TLD
    const compoundTlds = [
      'co.uk',
      'com.au',
      'co.nz',
      'co.jp',
      'com.br',
      'co.in',
    ];
    let nameParts: string[];
    const lastTwo = parts.slice(-2).join('.');
    if (parts.length > 2 && compoundTlds.includes(lastTwo)) {
      nameParts = parts.slice(0, -2);
    } else {
      nameParts = parts.slice(0, -1);
    }

    // Convert to title case
    const companyName = nameParts
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');

    logger.debug('Extracted company from domain', {
      email,
      domain,
      companyName,
    });

    return companyName;
  } catch (error) {
    logger.error('Failed to extract company from domain', {
      error: error instanceof Error ? error.message : 'Unknown error',
      email,
    });
    return '';
  }
}

/**
 * Get company suggestions from multiple email addresses
 */
export function getCompanySuggestionsFromEmails(emails: string[]): string[] {
  const suggestions = new Set<string>();

  emails.forEach((email) => {
    const company = extractCompanyFromDomain(email);
    if (company) {
      suggestions.add(company);
    }
  });

  return Array.from(suggestions);
}

/**
 * Format company option for display
 */
export function formatCompanyOption(company: CompanyOption): string {
  let display = company.name;

  const details: string[] = [];

  if (company.domain) {
    details.push(company.domain);
  }

  if (company.employeeCount) {
    if (company.employeeCount === 1) {
      details.push('1 employee');
    } else {
      details.push(`${company.employeeCount.toLocaleString()} employees`);
    }
  }

  if (details.length > 0) {
    display += ` • ${details.join(' • ')}`;
  }

  return display;
}

/**
 * Create a new company option for inline creation
 */
export function createNewCompanyOption(name: string): CompanyOption {
  return {
    id: `new-${Date.now()}`,
    name: name.trim(),
    isNew: true,
  };
}

/**
 * Validate company name
 */
export function validateCompanyName(name: string): {
  isValid: boolean;
  error?: string;
} {
  const trimmed = name.trim();

  if (!trimmed) {
    return { isValid: false, error: 'Company name is required' };
  }

  if (trimmed.length < 2) {
    return {
      isValid: false,
      error: 'Company name must be at least 2 characters',
    };
  }

  if (trimmed.length > 100) {
    return {
      isValid: false,
      error: 'Company name must be less than 100 characters',
    };
  }

  // Check for invalid characters
  const invalidChars = /[<>{}[\]\\]/;
  if (invalidChars.test(trimmed)) {
    return {
      isValid: false,
      error: 'Company name contains invalid characters',
    };
  }

  return { isValid: true };
}

/**
 * Debounced company search to avoid excessive API calls
 */
export class CompanySearcher {
  private timeoutId: ReturnType<typeof setTimeout> | null = null;
  private lastSearch: Promise<CompanySearchResult> | null = null;

  constructor(private debounceMs: number = 300) {}

  async searchDebounced(
    query: string,
    limit?: number
  ): Promise<CompanySearchResult> {
    return new Promise((resolve, reject) => {
      // Clear existing timeout
      if (this.timeoutId) {
        clearTimeout(this.timeoutId);
      }

      // If there's already a search in progress for the same query, wait for it
      if (this.lastSearch) {
        this.lastSearch.then(resolve).catch(reject);
        return;
      }

      this.timeoutId = setTimeout(async () => {
        try {
          this.lastSearch = searchCompanies(query, limit);
          const result = await this.lastSearch;
          this.lastSearch = null;
          resolve(result);
        } catch (error) {
          this.lastSearch = null;
          reject(error);
        }
      }, this.debounceMs);
    });
  }

  cancel() {
    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
    this.lastSearch = null;
  }
}
