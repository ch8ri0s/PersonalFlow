import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { CompanyEntityMixin } from './CompanyEntityMixin';
import { ServiceResult } from '../../types/services';
import {
  withServiceErrorHandling as baseWithServiceErrorHandling,
  createErrorContext,
} from '../../utils/errorHandling';
import { DomainAnalyzer, EmailSignatureParser, type EmailSignatureData } from '../../utils/domainAnalysis';

import { Company, CompanyEmployment } from './CompanyService';
import crypto from 'crypto';

// Re-export for backward compatibility
export type { EmailSignatureData } from '../../utils/domainAnalysis';

export interface ExtractionResult {
  company: Company;
  signatureData?: EmailSignatureData;
  confidence: number;
  extractionMethod: 'domain' | 'signature' | 'ai_inference';
}

/**
 * CompanyExtractionService - Extracts company information from emails and domains
 */
export class CompanyExtractionService extends DatabaseTransactionMixin {
  private companyEntityHelper = new CompanyEntityMixin();
  // Known domain mappings for common services that aren't companies
  private readonly NON_COMPANY_DOMAINS = new Set([
    'gmail.com',
    'yahoo.com',
    'hotmail.com',
    'outlook.com',
    'icloud.com',
    'aol.com',
    'protonmail.com',
    'tutanota.com',
    'fastmail.com',
    'yandex.com',
    'mail.ru',
    'qq.com',
    '163.com',
    'sina.com',
    'live.com',
    'msn.com',
    'me.com',
    'mac.com',
  ]);

  // Domain to company name mappings for well-known companies
  private readonly DOMAIN_COMPANY_MAP = new Map([
    ['apple.com', 'Apple Inc.'],
    ['google.com', 'Google'],
    ['microsoft.com', 'Microsoft'],
    ['amazon.com', 'Amazon'],
    ['meta.com', 'Meta'],
    ['facebook.com', 'Meta'],
    ['tesla.com', 'Tesla'],
    ['netflix.com', 'Netflix'],
    ['spotify.com', 'Spotify'],
    ['uber.com', 'Uber'],
    ['airbnb.com', 'Airbnb'],
    ['stripe.com', 'Stripe'],
    ['salesforce.com', 'Salesforce'],
    ['adobe.com', 'Adobe'],
    ['oracle.com', 'Oracle'],
    ['ibm.com', 'IBM'],
    ['intel.com', 'Intel'],
    ['cisco.com', 'Cisco'],
    ['nvidia.com', 'NVIDIA'],
    ['paypal.com', 'PayPal'],
    ['shopify.com', 'Shopify'],
    ['zoom.us', 'Zoom'],
    ['slack.com', 'Slack'],
    ['github.com', 'GitHub'],
    ['linkedin.com', 'LinkedIn'],
    ['twitter.com', 'Twitter'],
    ['x.com', 'X (formerly Twitter)'],
  ]);

  // International domain mappings for country detection
  private readonly INTERNATIONAL_DOMAINS = new Map([
    ['co.uk', 'United Kingdom'],
    ['co.au', 'Australia'],
    ['co.nz', 'New Zealand'],
    ['co.za', 'South Africa'],
    ['de', 'Germany'],
    ['fr', 'France'],
    ['it', 'Italy'],
    ['es', 'Spain'],
    ['nl', 'Netherlands'],
    ['se', 'Sweden'],
    ['dk', 'Denmark'],
    ['no', 'Norway'],
    ['fi', 'Finland'],
    ['pl', 'Poland'],
    ['cz', 'Czech Republic'],
    ['ch', 'Switzerland'],
    ['at', 'Austria'],
    ['be', 'Belgium'],
    ['ie', 'Ireland'],
    ['pt', 'Portugal'],
    ['gr', 'Greece'],
    ['ru', 'Russia'],
    ['jp', 'Japan'],
    ['kr', 'South Korea'],
    ['cn', 'China'],
    ['in', 'India'],
    ['sg', 'Singapore'],
    ['hk', 'Hong Kong'],
    ['tw', 'Taiwan'],
    ['ca', 'Canada'],
    ['mx', 'Mexico'],
    ['br', 'Brazil'],
    ['ar', 'Argentina'],
    ['cl', 'Chile'],
  ]);

  // Business domain indicators for confidence scoring
  private readonly BUSINESS_INDICATORS = {
    high: new Set([
      'corp',
      'inc',
      'llc',
      'ltd',
      'company',
      'co',
      'group',
      'enterprises',
    ]),
    medium: new Set([
      'tech',
      'technologies',
      'solutions',
      'services',
      'systems',
      'software',
    ]),
    low: new Set([
      'consulting',
      'partners',
      'associates',
      'ventures',
      'capital',
    ]),
  };

  // Patterns for email signature parsing
  private readonly SIGNATURE_PATTERNS = {
    companyName: [
      /^([A-Z][A-Za-z\s&.,'-]+(?:Inc|LLC|Ltd|Corp|Corporation|Company|Co|Group|Technologies|Tech|Solutions|Services|Industries|Enterprises))$/m,
      /\b(?:at|@)\s+([A-Z][A-Za-z\s&.,'-]+(?:Inc|LLC|Ltd|Corp|Corporation|Company|Co|Group))\b/i,
    ],
    jobTitle: [
      /^((?:Chief|Senior|Junior|Lead|Principal|Staff|Head of|Director of|VP of|Manager|Engineer|Developer|Designer|Analyst|Consultant|Specialist|Coordinator|Executive|Officer|President|Founder|Co-founder|CEO|CTO|CFO|COO|CMO)[A-Za-z\s,&-]+)$/m,
      /\b((?:Chief|Senior|Junior|Lead|Principal|Staff)\s+[A-Za-z\s]+(?:Engineer|Developer|Designer|Manager|Officer|Analyst))\b/i,
    ],
    address: [
      /(\d+\s+[A-Za-z\s]+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Place|Pl|Way)[,.\s]+[A-Za-z\s]+[,.\s]+[A-Z]{2}\s+\d{5}(?:-\d{4})?)/i,
      /(\d+\s+[A-Za-z\s,]+[,.\s]+(?:Suite|Ste|Floor|Fl|Unit|Apt)\s*[A-Za-z0-9]+[,.\s]+[A-Za-z\s]+[,.\s]+[A-Z]{2}\s+\d{5})/i,
    ],
    phone: [
      /(?:Phone|Tel|Cell|Mobile|Office|Direct)?:?\s*([+]?\d{1,3}[-.\s]?\(?\d{1,4}\)?[-.\s]?\d{1,4}[-.\s]?\d{1,4}[-.\s]?\d{0,4})/i,
      /\b(\+?\d{1,3}[-.\s]?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})\b/,
    ],
    website: [
      /(?:www\.|https?:\/\/)([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)/i,
      /\b([a-zA-Z0-9-]+\.[a-zA-Z]{2,}(?:\.[a-zA-Z]{2,})?)\b/,
    ],
  };

  constructor(db: DatabaseService) {
    super(db);
  }

  async initialize(): Promise<void> {
    logger.info('CompanyExtractionService initialized');
  }

  async shutdown(): Promise<void> {
    logger.info('CompanyExtractionService shut down');
  }

  /**
   * Extract company from email address domain
   */
  async extractFromEmail(
    email: string
  ): Promise<ServiceResult<Company | null>> {
    return await baseWithServiceErrorHandling(
      async (): Promise<Company | null> => {
        if (!email || !email.includes('@')) {
          logger.warn('Invalid email provided for company extraction', {
            email,
          });
          return null;
        }

        const domain = DomainAnalyzer.extractDomain(email);

        // Skip personal email domains
        if (DomainAnalyzer.isPersonalDomain(domain)) {
          logger.info('Skipping personal email domain', { domain });
          return null;
        }

        // Check if company already exists
        let company = await this.findCompanyByDomain(domain);

        if (!company) {
          // Create new company from domain
          try {
            company = await this.createCompanyFromDomain(domain);
            if (!company || !company.id) {
              throw new Error(
                'Company creation returned null or invalid company'
              );
            }
            logger.info('Created new company from domain', {
              domain,
              companyName: company.name,
              companyId: company.id,
            });
          } catch (error) {
            logger.error('Failed to create company from domain', {
              domain,
              error,
            });
            throw error;
          }
        }

        return company;
      },
      createErrorContext('extractFromEmail', 'CompanyExtractionService')
    );
  }

  /**
   * Extract company from email signature (BDD Scenario: Extract company from email signature)
   */
  async extractFromEmailSignature(
    signature: string,
    email: string
  ): Promise<ServiceResult<ExtractionResult | null>> {
    return await baseWithServiceErrorHandling(
      async (): Promise<ExtractionResult | null> => {
        const signatureData = EmailSignatureParser.parseSignature(signature);
        const domain = DomainAnalyzer.extractDomain(email);

        // Skip if no company info found
        if (
          !signatureData.companyName &&
          DomainAnalyzer.isPersonalDomain(domain)
        ) {
          return null;
        }

        // Find or create company
        let company = await this.findCompanyByNameAndDomain(
          signatureData.companyName || '',
          domain
        );

        if (!company) {
          company = await this.createCompanyFromSignature(
            signatureData,
            domain
          );
        }

        // Update company with additional signature data
        if (
          signatureData.address ||
          signatureData.website ||
          signatureData.phone
        ) {
          await this.updateCompanyFromSignature(company.id, signatureData);
        }

        const result: ExtractionResult = {
          company,
          signatureData,
          confidence: DomainAnalyzer.calculateConfidence(domain, signatureData).score,
          extractionMethod: signatureData.companyName ? 'signature' : 'domain',
        };

        logger.info('Extracted company from email signature', {
          companyId: company.id,
          companyName: company.name,
          confidence: result.confidence,
        });

        return result;
      },
      createErrorContext(
        'extractFromEmailSignature',
        'CompanyExtractionService'
      )
    );
  }

  /**
   * Extract potential companies from all contacts for review (without creating them)
   */
  // eslint-disable-next-line max-lines-per-function
  async extractCompaniesForReview(): Promise<
    ServiceResult<{
      potentialCompanies: Array<{
        id: string;
        name: string;
        domain?: string;
        website?: string;
        confidence_score?: number;
        source: string;
        sourceContact: {
          id: string;
          name: string;
          email: string;
        };
        isNew: boolean;
      }>;
      summary: {
        processed: number;
        extracted: number;
        errors: string[];
      };
    }>
  > {
    return await baseWithServiceErrorHandling(
      // eslint-disable-next-line max-lines-per-function
      async (): Promise<{
        potentialCompanies: Array<{
          id: string;
          name: string;
          domain?: string;
          website?: string;
          confidence_score?: number;
          source: string;
          sourceContact: {
            id: string;
            name: string;
            email: string;
          };
          isNew: boolean;
        }>;
        summary: {
          processed: number;
          extracted: number;
          errors: string[];
        };
      }> => {
        const contacts = await this.getContactsWithEmails();
        const potentialCompanies: any[] = [];
        const summary = {
          processed: 0,
          extracted: 0,
          errors: [] as string[],
        };

        logger.info(
          `Processing ${contacts.length} contacts for company extraction review`
        );

        // Process in batches to avoid overwhelming the system
        const batchSize = 10;
        for (let i = 0; i < contacts.length; i += batchSize) {
          const batch = contacts.slice(i, i + batchSize);

          await Promise.all(
            batch.map(async (contact) => {
              const result = await this.processContactForReview(contact);

              if (result.potentialCompany) {
                potentialCompanies.push(result.potentialCompany);
                summary.extracted++;
              }

              if (result.error) {
                summary.errors.push(result.error);
              }

              summary.processed++;
            })
          );
        }

        logger.info('Company extraction for review completed', {
          ...summary,
          potentialCompaniesCount: potentialCompanies.length,
        });

        return {
          potentialCompanies,
          summary,
        };
      },
      createErrorContext(
        'extractCompaniesForReview',
        'CompanyExtractionService'
      )
    );
  }

  /**
   * Process all contacts to extract companies (BDD: Process all contacts and populate companies)
   */
  async processAllContacts(): Promise<
    ServiceResult<{
      processed: number;
      companiesCreated: number;
      employmentsCreated: number;
      errors: string[];
    }>
  > {
    return await baseWithServiceErrorHandling(
      async (): Promise<{
        processed: number;
        companiesCreated: number;
        employmentsCreated: number;
        errors: string[];
      }> => {
        const contacts = await this.getContactsWithEmails();
        const results = {
          processed: 0,
          companiesCreated: 0,
          employmentsCreated: 0,
          errors: [] as string[],
        };

        logger.info(
          `Starting company extraction for ${contacts.length} contacts`
        );

        // Process in batches to avoid overwhelming the system
        const batchSize = 10;
        for (let i = 0; i < contacts.length; i += batchSize) {
          const batch = contacts.slice(i, i + batchSize);

          await Promise.all(
            batch.map(async (contact) => {
              const result = await this.processContactForExtraction(contact);

              results.companiesCreated += result.companiesCreated;
              results.employmentsCreated += result.employmentsCreated;
              results.processed++;

              if (result.error) {
                results.errors.push(result.error);
              }
            })
          );
        }

        logger.info('Company extraction completed', results);
        return results;
      },
      createErrorContext('processAllContacts', 'CompanyExtractionService')
    );
  }

  // ==================== Private Helper Methods ====================

  private extractDomain(email: string): string {
    return DomainAnalyzer.extractDomain(email);
  }

  /**
   * Get contacts with email addresses for company extraction
   */
  private async getContactsWithEmails(): Promise<Array<{
    id: string;
    first_name: string;
    last_name: string;
    job_title?: string;
    created_at: string;
    email: string;
  }>> {
    return await this.db.dbAll(`
      SELECT DISTINCT c.*, cm.value as email
      FROM contacts c
      JOIN contact_methods cm ON c.id = cm.contact_id
      WHERE cm.method_type = 'email'
        AND cm.value IS NOT NULL
        AND cm.value != ''
      ORDER BY c.created_at DESC
    `);
  }

  /**
   * Process a single contact for company extraction (for review)
   */
  private async processContactForReview(contact: any): Promise<{
    potentialCompany?: {
      id: string;
      name: string;
      domain?: string;
      website?: string;
      confidence_score?: number;
      source: string;
      sourceContact: {
        id: string;
        name: string;
        email: string;
      };
      isNew: boolean;
    };
    error?: string;
  }> {
    try {
      logger.info('Processing contact for company extraction review', {
        contactId: contact.id,
        email: contact.email,
      });

      const extractResult = await this.extractFromEmail(contact.email);

      if (extractResult.success && extractResult.data) {
        const potentialCompany = extractResult.data;

        // Only include if it's a new company (not already in database)
        const existingCompany = await this.findCompanyByDomain(
          potentialCompany.domain || ''
        );

        if (!existingCompany) {
          return {
            potentialCompany: {
              id: potentialCompany.id,
              name: potentialCompany.name,
              domain: potentialCompany.domain,
              website: potentialCompany.website,
              confidence_score: potentialCompany.confidence_score,
              source: contact.email,
              sourceContact: {
                id: contact.id,
                name: `${contact.first_name} ${contact.last_name}`.trim(),
                email: contact.email,
              },
              isNew: true,
            },
          };
        } else {
          logger.info('Skipping existing company', {
            companyName: potentialCompany.name,
            existingCompanyName: existingCompany.name,
          });
        }
      }

      return {};
    } catch (error) {
      const errorMessage = `Contact ${contact.id}: ${error}`;
      logger.warn('Failed to process contact for extraction review', {
        contactId: contact.id,
        error,
      });
      return { error: errorMessage };
    }
  }

  /**
   * Process a single contact for company extraction and employment creation
   */
  private async processContactForExtraction(contact: any): Promise<{
    companiesCreated: number;
    employmentsCreated: number;
    error?: string;
  }> {
    try {
      logger.info('Processing contact for company extraction', {
        contactId: contact.id,
        email: contact.email,
      });

      const extractResult = await this.extractFromEmail(contact.email);

      logger.info('Extract result', {
        contactId: contact.id,
        success: extractResult.success,
        hasData: !!extractResult.data,
        companyId: extractResult.data?.id,
        companyName: extractResult.data?.name,
      });

      if (extractResult.success && extractResult.data) {
        const company = extractResult.data;

        // Validate company data before proceeding
        if (!company.id || !contact.id) {
          throw new Error(
            `Invalid IDs - Company: ${company.id}, Contact: ${contact.id}`
          );
        }

        // Check if this is a new company
        const isNewCompany = await this.isNewlyCreatedCompany(company.id);
        const companiesCreated = isNewCompany ? 1 : 0;

        // Link contact to company
        const employmentResult = await this.linkContactToCompany(
          contact.id,
          company.id,
          {
            role: contact.job_title,
            isPrimary: true,
            detectionMethod: 'email_domain',
          }
        );

        const employmentsCreated = employmentResult.isNew ? 1 : 0;

        return { companiesCreated, employmentsCreated };
      }

      return { companiesCreated: 0, employmentsCreated: 0 };
    } catch (error) {
      const errorMessage = `Contact ${contact.id}: ${error}`;
      logger.warn('Failed to process contact', {
        contactId: contact.id,
        error,
      });
      return { companiesCreated: 0, employmentsCreated: 0, error: errorMessage };
    }
  }

  /**
   * Enhanced domain analysis with subsidiary detection
   */
  private analyzeDomain(domain: string): {
    primaryDomain: string;
    isSubdomain: boolean;
    subsidiaryInfo?: string;
    country?: string;
    businessIndicators: string[];
  } {
    const parts = domain.split('.');
    const analysis = {
      primaryDomain: domain,
      isSubdomain: false,
      businessIndicators: [] as string[],
      country: undefined as string | undefined,
      subsidiaryInfo: undefined as string | undefined,
    };

    // Handle international domains
    const tld = parts.slice(-2).join('.');
    if (this.INTERNATIONAL_DOMAINS.has(tld)) {
      analysis.country = this.INTERNATIONAL_DOMAINS.get(tld);
      if (parts.length > 3) {
        analysis.isSubdomain = true;
        analysis.subsidiaryInfo = parts[0];
        analysis.primaryDomain = parts.slice(1).join('.');
      }
    } else if (parts.length > 2) {
      // Check for subdomain in standard TLD
      analysis.isSubdomain = true;
      analysis.subsidiaryInfo = parts[0];
      analysis.primaryDomain = parts.slice(1).join('.');
    }

    // Identify business indicators
    const domainText = domain.toLowerCase();
    for (const [level, indicators] of Object.entries(
      this.BUSINESS_INDICATORS
    )) {
      for (const indicator of indicators) {
        if (domainText.includes(indicator)) {
          analysis.businessIndicators.push(`${level}:${indicator}`);
        }
      }
    }

    return analysis;
  }

  /**
   * Advanced confidence scoring combining multiple factors
   */
  private calculateAdvancedConfidence(
    domain: string,
    signatureData?: EmailSignatureData,
    contextualClues?: string[]
  ): {
    score: number;
    factors: Record<string, number>;
    reasoning: string[];
  } {
    const factors: Record<string, number> = {};
    const reasoning: string[] = [];

    // Factor 1: Domain analysis
    const domainAnalysis = this.analyzeDomain(domain);
    if (this.DOMAIN_COMPANY_MAP.has(domainAnalysis.primaryDomain)) {
      factors.knownDomain = 0.95;
      reasoning.push('Known company domain');
    } else if (domainAnalysis.businessIndicators.length > 0) {
      const highCount = domainAnalysis.businessIndicators.filter((i) =>
        i.startsWith('high:')
      ).length;
      const mediumCount = domainAnalysis.businessIndicators.filter((i) =>
        i.startsWith('medium:')
      ).length;
      factors.businessIndicators = Math.min(
        0.8,
        0.3 + highCount * 0.25 + mediumCount * 0.15
      );
      reasoning.push(
        `Business indicators found: ${domainAnalysis.businessIndicators.join(', ')}`
      );
    } else {
      factors.businessIndicators = 0.5;
    }

    // Factor 2: Domain structure
    if (domainAnalysis.isSubdomain) {
      factors.subdomainPenalty = -0.1;
      reasoning.push('Subdomain detected - may be subsidiary');
    }

    // Factor 3: International domain
    if (domainAnalysis.country) {
      factors.international = 0.1;
      reasoning.push(`International domain: ${domainAnalysis.country}`);
    }

    // Factor 4: Email signature data
    if (signatureData) {
      if (signatureData.companyName) {
        factors.signatureName = 0.2;
        reasoning.push('Company name found in signature');
      }
      if (signatureData.address) {
        factors.signatureAddress = 0.1;
        reasoning.push('Company address found');
      }
      if (signatureData.website) {
        factors.signatureWebsite = 0.1;
        reasoning.push('Website found in signature');
      }
      if (signatureData.phone) {
        factors.signaturePhone = 0.05;
        reasoning.push('Phone number found');
      }
    }

    // Factor 5: Contextual clues
    if (contextualClues && contextualClues.length > 0) {
      factors.contextual = Math.min(0.15, contextualClues.length * 0.05);
      reasoning.push(`Contextual clues: ${contextualClues.join(', ')}`);
    }

    // Calculate final score with base confidence
    const baseConfidence = 0.6;
    const factorSum = Object.values(factors).reduce(
      (sum, value) => sum + value,
      0
    );
    const finalScore = Math.min(
      0.98,
      Math.max(0.1, baseConfidence + factorSum)
    );

    return {
      score: finalScore,
      factors,
      reasoning,
    };
  }

  private parseEmailSignature(signature: string): EmailSignatureData {
    const data: EmailSignatureData = {};

    // Extract company name
    // BUG FIX: Safe regex match access to prevent undefined errors
    for (const pattern of this.SIGNATURE_PATTERNS.companyName) {
      const match = signature.match(pattern);
      if (match && match[1]) {
        data.companyName = match[1].trim();
        break;
      }
    }

    // Extract job title
    for (const pattern of this.SIGNATURE_PATTERNS.jobTitle) {
      const match = signature.match(pattern);
      if (match && match[1]) {
        data.jobTitle = match[1].trim();
        break;
      }
    }

    // Extract address
    for (const pattern of this.SIGNATURE_PATTERNS.address) {
      const match = signature.match(pattern);
      if (match && match[1]) {
        data.address = match[1].trim();
        break;
      }
    }

    // Extract phone
    for (const pattern of this.SIGNATURE_PATTERNS.phone) {
      const match = signature.match(pattern);
      if (match && match[1]) {
        data.phone = match[1].trim();
        break;
      }
    }

    // Extract website
    for (const pattern of this.SIGNATURE_PATTERNS.website) {
      const match = signature.match(pattern);
      if (match && match[1]) {
        data.website = match[1].trim();
        if (!data.website.startsWith('http')) {
          data.website = `https://${data.website}`;
        }
        break;
      }
    }

    // Extract person name (usually first line)
    const lines = signature
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l);
    if (lines.length > 0 && !data.personName) {
      const firstLine = lines[0];
      // Check if it looks like a name (not a company or title)
      if (
        !firstLine.match(
          /(?:Inc|LLC|Ltd|Corp|Company|Chief|Senior|Manager|Director)/i
        )
      ) {
        data.personName = firstLine;
      }
    }

    return data;
  }

  private async findCompanyByDomain(domain: string): Promise<Company | null> {
    // First check by exact domain match in entities table
    let entity = await this.db.dbGet(
      `SELECT * FROM entities
       WHERE type = 'company'
       AND (LOWER(JSON_EXTRACT(properties, '$.domain')) = ?
            OR LOWER(JSON_EXTRACT(properties, '$.website')) LIKE ?)`,
      [domain, `%${domain}%`]
    );

    if (!entity) {
      // Try to find by company name if it's a known mapping
      const knownName = DomainAnalyzer.getKnownCompanyName(domain);
      if (knownName) {
        entity = await this.db.dbGet(
          "SELECT * FROM entities WHERE type = 'company' AND LOWER(name) = ?",
          [knownName.toLowerCase()]
        );
      }
    }

    return this.companyEntityHelper.entityToCompany(entity);
  }

  private async findCompanyByNameAndDomain(
    name: string,
    domain: string
  ): Promise<Company | null> {
    if (!name) {
      return this.findCompanyByDomain(domain);
    }

    // Try exact name match first
    let entity = await this.db.dbGet(
      `SELECT * FROM entities
       WHERE type = 'company'
       AND (LOWER(name) = ?
            OR (LOWER(name) = ? AND LOWER(JSON_EXTRACT(properties, '$.domain')) = ?))`,
      [name.toLowerCase(), name.toLowerCase(), domain]
    );

    if (!entity) {
      // Try fuzzy name match
      entity = await this.db.dbGet(
        `SELECT * FROM entities
         WHERE type = 'company'
         AND LOWER(name) LIKE ?
         AND (JSON_EXTRACT(properties, '$.domain') IS NULL
              OR LOWER(JSON_EXTRACT(properties, '$.domain')) = ?)`,
        [`%${name.toLowerCase()}%`, domain]
      );
    }

    return this.companyEntityHelper.entityToCompany(entity);
  }

  private async createCompanyFromDomain(domain: string): Promise<Company> {
    logger.info('Creating company from domain', { domain });

    const companyName = DomainAnalyzer.inferCompanyName(domain);

    const company: Company = {
      id: crypto.randomUUID(),
      name: companyName,
      domain: domain,
      website: `https://${domain}`,
      confidence_score: DomainAnalyzer.calculateConfidence(domain).score,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    logger.info('Company data prepared', {
      id: company.id,
      name: company.name,
      domain: company.domain,
    });

    try {
      // Use the helper to create the entity
      const createdCompany = await this.companyEntityHelper.createCompanyEntity(this.db, company);
      logger.info('Company entity created successfully', {
        id: createdCompany.id,
        name: createdCompany.name,
      });
      return createdCompany;
    } catch (error) {
      logger.error('Failed to create company entity', {
        domain,
        companyName,
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
      throw error;
    }
  }

  private async createCompanyFromSignature(
    signatureData: EmailSignatureData,
    domain: string
  ): Promise<Company> {
    const companyName =
      signatureData.companyName || DomainAnalyzer.inferCompanyName(domain);

    const company: Company = {
      id: crypto.randomUUID(),
      name: companyName,
      domain: domain,
      website: signatureData.website || `https://${domain}`,
      location: signatureData.address,
      confidence_score: DomainAnalyzer.calculateConfidence(domain, signatureData).score,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Use the helper to create the entity
    return await this.companyEntityHelper.createCompanyEntity(this.db, company);
  }

  private async updateCompanyFromSignature(
    companyId: string,
    signatureData: EmailSignatureData
  ): Promise<void> {
    const updates: Partial<Company> = {};

    if (signatureData.address) {
      updates.location = signatureData.address;
    }

    if (signatureData.website) {
      updates.website = signatureData.website;
    }

    if (Object.keys(updates).length > 0) {
      await this.companyEntityHelper.updateCompanyEntity(this.db, companyId, updates);
    }
  }

  private inferCompanyName(domain: string): string {
    // Check known mappings first
    if (this.DOMAIN_COMPANY_MAP.has(domain)) {
      return this.DOMAIN_COMPANY_MAP.get(domain)!;
    }

    // Extract base name from domain
    const parts = domain.split('.');
    const baseName = parts[0];

    // Capitalize and clean up
    return baseName
      .split(/[-_]/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  private calculateDomainConfidence(domain: string): number {
    const analysis = this.calculateAdvancedConfidence(domain);
    return analysis.score;
  }

  private calculateExtractionConfidence(
    signatureData: EmailSignatureData,
    domain: string
  ): number {
    const analysis = this.calculateAdvancedConfidence(domain, signatureData);
    return analysis.score;
  }

  private async linkContactToCompany(
    contactId: string,
    companyId: string,
    options: {
      role?: string;
      isPrimary?: boolean;
      detectionMethod?: CompanyEmployment['detection_method'];
    }
  ): Promise<{ employment: CompanyEmployment; isNew: boolean }> {
    // Check if employment already exists in relations table
    const existingRelation = await this.db.dbGet(
      "SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ? AND type = 'employment'",
      [contactId, companyId]
    );

    if (existingRelation) {
      // Transform relation back to CompanyEmployment format
      const properties = JSON.parse(existingRelation.properties || '{}');
      const employment: CompanyEmployment = {
        id: existingRelation.id,
        contact_id: existingRelation.from_entity_id,
        company_id: existingRelation.to_entity_id,
        role: properties.role,
        start_date: properties.start_date,
        end_date: properties.end_date,
        is_primary: Boolean(properties.is_primary),
        confidence_score: existingRelation.confidence || 1.0,
        detection_method: properties.detection_method || 'manual',
        created_at: existingRelation.created_at,
      };
      return { employment, isNew: false };
    }

    // If setting as primary, unset other primary employments
    if (options.isPrimary) {
      // Get all employment relations for this contact
      const otherEmployments = await this.db.dbAll(
        "SELECT id, properties FROM relations WHERE from_entity_id = ? AND type = 'employment'",
        [contactId]
      );

      // Update each to set is_primary to false
      for (const emp of otherEmployments) {
        const props = JSON.parse(emp.properties || '{}');
        props.is_primary = false;
        await this.db.dbRun(
          'UPDATE relations SET properties = ? WHERE id = ?',
          [JSON.stringify(props), emp.id]
        );
      }
    }

    const employment: CompanyEmployment = {
      id: crypto.randomUUID(),
      contact_id: contactId,
      company_id: companyId,
      role: options.role,
      is_primary: options.isPrimary || false,
      confidence_score: 0.8,
      detection_method: options.detectionMethod || 'email_domain',
      created_at: new Date().toISOString(),
    };

    // Insert into relations table
    await this.db.dbRun(
      `INSERT INTO relations
       (id, from_entity_id, to_entity_id, type, properties, confidence, created_at)
       VALUES (?, ?, ?, 'employment', ?, ?, ?)`,
      [
        employment.id,
        employment.contact_id,
        employment.company_id,
        JSON.stringify({
          role: employment.role,
          is_primary: employment.is_primary,
          detection_method: employment.detection_method,
        }),
        employment.confidence_score,
        employment.created_at,
      ]
    );

    return { employment, isNew: true };
  }

  private async isNewlyCreatedCompany(companyId: string): Promise<boolean> {
    const entity = await this.db.dbGet(
      "SELECT created_at FROM entities WHERE id = ? AND type = 'company'",
      [companyId]
    );

    if (!entity) return false;

    // Consider it new if created in the last minute
    const createdAt = new Date(entity.created_at).getTime();
    const now = Date.now();
    return now - createdAt < 60000; // 1 minute
  }
}
