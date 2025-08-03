import { BaseService } from '../BaseService';
import { CompanyService } from '../company/CompanyService';
import { logger } from '../../utils/logger';

export interface CompanyAutocompleteResult {
  id?: string;
  name: string;
  domain?: string;
  employees?: number;
  industry?: string;
  description?: string;
  isExisting: boolean;
  matchScore: number;
}

export interface CompanyCreationData {
  name: string;
  domain?: string;
  industry?: string;
  description?: string;
  linkedinUrl?: string;
}

export class CompanyAutocompleteService extends BaseService {
  private companyService: CompanyService;
  private cache: Map<string, { results: CompanyAutocompleteResult[]; timestamp: number }> = new Map();
  private readonly cacheDurationMs = 5 * 60 * 1000; // 5 minutes

  constructor(companyService: CompanyService) {
    super('CompanyAutocompleteService');
    this.companyService = companyService;
  }

  async initializeService(): Promise<void> {
    logger.info('Initializing CompanyAutocompleteService');
    // Service is ready to use immediately
  }

  /**
   * Search for companies with autocomplete functionality
   */
  async searchCompanies(query: string, limit: number = 10): Promise<CompanyAutocompleteResult[]> {
    if (!query || query.trim().length < 2) {
      return [];
    }

    const normalizedQuery = query.trim().toLowerCase();
    
    try {
      // Check cache first
      const cached = this.cache.get(normalizedQuery);
      if (cached && (Date.now() - cached.timestamp) < this.cacheDurationMs) {
        logger.debug('Returning cached company search results', { query: normalizedQuery });
        return cached.results.slice(0, limit);
      }

      // Search existing companies
      const existingCompanies = await this.searchExistingCompanies(normalizedQuery, limit);
      
      // Add "Create new company" option if query doesn't match exactly
      const results: CompanyAutocompleteResult[] = [...existingCompanies];
      
      const exactMatch = existingCompanies.find(company => 
        company.name.toLowerCase() === normalizedQuery
      );
      
      if (!exactMatch) {
        results.unshift({
          name: query.trim(),
          isExisting: false,
          matchScore: 0,
          description: `Create new company "${query.trim()}"`
        });
      }

      // Cache results
      this.cache.set(normalizedQuery, { results, timestamp: Date.now() });
      
      return results.slice(0, limit);
    } catch (error) {
      logger.error('Company autocomplete search failed:', error as any);
      
      // Return fallback "create new" option
      return [{
        name: query.trim(),
        isExisting: false,
        matchScore: 0,
        description: `Create new company "${query.trim()}"`
      }];
    }
  }

  /**
   * Create a new company
   */
  async createCompany(companyData: CompanyCreationData): Promise<{ id: string; name: string }> {
    try {
      logger.info('Creating new company', { name: companyData.name });
      
      // Extract domain from company name if not provided
      if (!companyData.domain && companyData.name) {
        companyData.domain = this.inferDomainFromName(companyData.name);
      }

      const result = await this.companyService.create({
        name: companyData.name,
        domain: companyData.domain,
        industry: companyData.industry,
        description: companyData.description,
        linkedin: companyData.linkedinUrl,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Failed to create company');
      }

      // Clear cache to include new company in future searches
      this.clearCache();

      logger.info('Company created successfully', { 
        id: result.data.id, 
        name: result.data.name 
      });

      return {
        id: result.data.id!,
        name: result.data.name
      };
    } catch (error) {
      logger.error('Failed to create company:', error as any);
      throw new Error(`Failed to create company: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Get company details by ID
   */
  async getCompanyById(id: string): Promise<CompanyAutocompleteResult | null> {
    try {
      const result = await this.companyService.getById(id);
      if (!result.success || !result.data) {
        return null;
      }

      const company = result.data;
      return {
        id: company.id,
        name: company.name,
        domain: company.domain,
        employees: company.employees,
        industry: company.industry,
        description: company.description,
        isExisting: true,
        matchScore: 100
      };
    } catch (error) {
      logger.error('Failed to get company by ID:', error as any);
      return null;
    }
  }

  /**
   * Extract company information from email domain
   */
  async getCompanyFromEmailDomain(email: string): Promise<CompanyAutocompleteResult | null> {
    const domain = this.extractDomainFromEmail(email);
    if (!domain || this.isPersonalEmailDomain(domain)) {
      return null;
    }

    try {
      // Search for existing company with this domain
      const result = await this.companyService.getAll();
      if (!result.success || !result.data) {
        // Generate company name from domain if no existing company found
        const companyName = this.generateCompanyNameFromDomain(domain);
        return {
          name: companyName,
          domain: domain,
          isExisting: false,
          matchScore: 80,
          description: `Inferred from email domain: ${domain}`
        };
      }

      const companyWithDomain = result.data.find(company => 
        company.domain && company.domain.toLowerCase() === domain.toLowerCase()
      );

      if (companyWithDomain) {
        return {
          id: companyWithDomain.id,
          name: companyWithDomain.name,
          domain: companyWithDomain.domain,
          employees: companyWithDomain.employees,
          industry: companyWithDomain.industry,
          description: companyWithDomain.description,
          isExisting: true,
          matchScore: 100
        };
      }

      // Suggest creating company from domain
      const companyName = this.generateCompanyNameFromDomain(domain);
      return {
        name: companyName,
        domain: domain,
        isExisting: false,
        matchScore: 80,
        description: `Inferred from email domain: ${domain}`
      };
    } catch (error) {
      logger.error('Failed to get company from email domain:', error as any);
      return null;
    }
  }

  /**
   * Search existing companies in database
   */
  private async searchExistingCompanies(query: string, limit: number): Promise<CompanyAutocompleteResult[]> {
    try {
      const result = await this.companyService.getAll();
      if (!result.success || !result.data) {
        return [];
      }

      const queryLower = query.toLowerCase();
      const filteredCompanies = result.data
        .filter(company => 
          company.name.toLowerCase().includes(queryLower) ||
          (company.domain && company.domain.toLowerCase().includes(queryLower))
        )
        .map(company => ({
          id: company.id,
          name: company.name,
          domain: company.domain,
          employees: company.employees,
          industry: company.industry,
          description: company.description,
          isExisting: true,
          matchScore: this.calculateMatchScore(query, company.name)
        }))
        .sort((a, b) => b.matchScore - a.matchScore)
        .slice(0, limit);

      return filteredCompanies;
    } catch (error) {
      logger.error('Failed to search existing companies:', error as any);
      return [];
    }
  }

  /**
   * Calculate match score between query and company name
   */
  private calculateMatchScore(query: string, companyName: string): number {
    const queryLower = query.toLowerCase();
    const nameLower = companyName.toLowerCase();

    // Exact match
    if (queryLower === nameLower) {
      return 100;
    }

    // Starts with query
    if (nameLower.startsWith(queryLower)) {
      return 90;
    }

    // Contains query
    if (nameLower.includes(queryLower)) {
      return 70;
    }

    // Word-based matching
    const queryWords = queryLower.split(/\s+/);
    const nameWords = nameLower.split(/\s+/);
    
    let matchingWords = 0;
    queryWords.forEach(queryWord => {
      if (nameWords.some(nameWord => nameWord.includes(queryWord) || queryWord.includes(nameWord))) {
        matchingWords++;
      }
    });

    if (matchingWords > 0) {
      return (matchingWords / queryWords.length) * 60;
    }

    // Fuzzy string matching (simple implementation)
    const maxLength = Math.max(queryLower.length, nameLower.length);
    const distance = this.calculateLevenshteinDistance(queryLower, nameLower);
    const similarity = (maxLength - distance) / maxLength;
    
    return Math.max(0, similarity * 50);
  }

  /**
   * Calculate Levenshtein distance between two strings
   */
  private calculateLevenshteinDistance(str1: string, str2: string): number {
    const matrix: number[][] = [];
    const len1 = str1.length;
    const len2 = str2.length;

    for (let i = 0; i <= len2; i++) {
      matrix[i] = [i];
    }

    for (let j = 0; j <= len1; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= len2; i++) {
      for (let j = 1; j <= len1; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }

    return matrix[len2][len1];
  }

  /**
   * Extract domain from email address
   */
  private extractDomainFromEmail(email: string): string | null {
    const emailRegex = /^[^\s@]+@([^\s@]+\.[^\s@]+)$/;
    const match = email.match(emailRegex);
    return match ? match[1].toLowerCase() : null;
  }

  /**
   * Check if domain is a personal email provider
   */
  private isPersonalEmailDomain(domain: string): boolean {
    const personalDomains = [
      'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'aol.com',
      'icloud.com', 'me.com', 'mac.com', 'live.com', 'msn.com',
      'ymail.com', 'rocketmail.com', 'protonmail.com', 'tutanota.com'
    ];
    
    return personalDomains.includes(domain.toLowerCase());
  }

  /**
   * Generate company name from domain
   */
  private generateCompanyNameFromDomain(domain: string): string {
    // Remove common TLDs and subdomains
    const cleanDomain = domain
      .replace(/^www\./, '')
      .replace(/\.(com|org|net|edu|gov|co\.uk|co|io|ai)$/, '');
    
    // Convert to title case
    return cleanDomain
      .split('.')
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  /**
   * Infer domain from company name
   */
  private inferDomainFromName(name: string): string {
    // Simple domain inference - convert to lowercase, remove spaces and special chars
    const cleanName = name
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, '')
      .replace(/(inc|ltd|llc|corp|corporation|company)$/, '');
    
    return `${cleanName}.com`;
  }

  /**
   * Clear autocomplete cache
   */
  clearCache(): void {
    this.cache.clear();
    logger.debug('Company autocomplete cache cleared');
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): { size: number; oldestEntry: number | null } {
    const now = Date.now();
    let oldestTimestamp: number | null = null;
    
    for (const [, { timestamp }] of this.cache) {
      if (oldestTimestamp === null || timestamp < oldestTimestamp) {
        oldestTimestamp = timestamp;
      }
    }

    return {
      size: this.cache.size,
      oldestEntry: oldestTimestamp ? now - oldestTimestamp : null
    };
  }

  /**
   * Cleanup expired cache entries
   */
  private cleanupCache(): void {
    const now = Date.now();
    for (const [key, { timestamp }] of this.cache) {
      if (now - timestamp > this.cacheDurationMs) {
        this.cache.delete(key);
      }
    }
  }
}