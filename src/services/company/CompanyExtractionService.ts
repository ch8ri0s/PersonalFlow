// @ts-nocheck
import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { ServiceResult } from '../../types/services';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';

// Wrapper function that provides default context for company services
const withServiceErrorHandling = async <T>(
  operation: () => Promise<T>,
  operationName = 'extraction_operation'
): Promise<{ success: boolean; data?: T; error?: string }> => {
  return baseWithServiceErrorHandling(
    operation,
    createErrorContext(operationName, 'CompanyExtractionService')
  );
};
import { Company, CompanyEmployment } from './CompanyService';
import crypto from 'crypto';

export interface EmailSignatureData {
  companyName?: string;
  personName?: string;
  jobTitle?: string;
  address?: string;
  phone?: string;
  website?: string;
  additionalInfo?: Record<string, string>;
}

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
  // Known domain mappings for common services that aren't companies
  private readonly NON_COMPANY_DOMAINS = new Set([
    'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com',
    'aol.com', 'protonmail.com', 'tutanota.com', 'fastmail.com',
    'yandex.com', 'mail.ru', 'qq.com', '163.com', 'sina.com',
    'live.com', 'msn.com', 'me.com', 'mac.com'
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
    ['x.com', 'X (formerly Twitter)']
  ]);

  // Patterns for email signature parsing
  private readonly SIGNATURE_PATTERNS = {
    companyName: [
      /^([A-Z][A-Za-z\s&.,'-]+(?:Inc|LLC|Ltd|Corp|Corporation|Company|Co|Group|Technologies|Tech|Solutions|Services|Industries|Enterprises))$/m,
      /\b(?:at|@)\s+([A-Z][A-Za-z\s&.,'-]+(?:Inc|LLC|Ltd|Corp|Corporation|Company|Co|Group))\b/i
    ],
    jobTitle: [
      /^((?:Chief|Senior|Junior|Lead|Principal|Staff|Head of|Director of|VP of|Manager|Engineer|Developer|Designer|Analyst|Consultant|Specialist|Coordinator|Executive|Officer|President|Founder|Co-founder|CEO|CTO|CFO|COO|CMO)[A-Za-z\s,&-]+)$/m,
      /\b((?:Chief|Senior|Junior|Lead|Principal|Staff)\s+[A-Za-z\s]+(?:Engineer|Developer|Designer|Manager|Officer|Analyst))\b/i
    ],
    address: [
      /(\d+\s+[A-Za-z\s]+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Place|Pl|Way)[,.\s]+[A-Za-z\s]+[,.\s]+[A-Z]{2}\s+\d{5}(?:-\d{4})?)/i,
      /(\d+\s+[A-Za-z\s,]+[,.\s]+(?:Suite|Ste|Floor|Fl|Unit|Apt)\s*[A-Za-z0-9]+[,.\s]+[A-Za-z\s]+[,.\s]+[A-Z]{2}\s+\d{5})/i
    ],
    phone: [
      /(?:Phone|Tel|Cell|Mobile|Office|Direct)?:?\s*([+]?\d{1,3}[-.\s]?\(?\d{1,4}\)?[-.\s]?\d{1,4}[-.\s]?\d{1,4}[-.\s]?\d{0,4})/i,
      /\b(\+?\d{1,3}[-.\s]?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})\b/
    ],
    website: [
      /(?:www\.|https?:\/\/)([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)/i,
      /\b([a-zA-Z0-9-]+\.[a-zA-Z]{2,}(?:\.[a-zA-Z]{2,})?)\b/
    ]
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
  async extractFromEmail(email: string): Promise<ServiceResult<Company | null>> {
    return withServiceErrorHandling(async () => {
      if (!email || !email.includes('@')) {
        logger.warn('Invalid email provided for company extraction', { email });
        return { success: true, data: null };
      }

      const domain = this.extractDomain(email);
      
      // Skip personal email domains
      if (this.NON_COMPANY_DOMAINS.has(domain)) {
        logger.info('Skipping personal email domain', { domain });
        return { success: true, data: null };
      }

      // Check if company already exists
      let company = await this.findCompanyByDomain(domain);
      
      if (!company) {
        // Create new company from domain
        company = await this.createCompanyFromDomain(domain);
        logger.info('Created new company from domain', { 
          domain, 
          companyName: company.name,
          companyId: company.id 
        });
      }

      return { success: true, data: company };
    });
  }

  /**
   * Extract company from email signature (BDD Scenario: Extract company from email signature)
   */
  async extractFromEmailSignature(signature: string, email: string): Promise<ServiceResult<ExtractionResult | null>> {
    return withServiceErrorHandling(async () => {
      const signatureData = this.parseEmailSignature(signature);
      const domain = this.extractDomain(email);

      // Skip if no company info found
      if (!signatureData.companyName && this.NON_COMPANY_DOMAINS.has(domain)) {
        return { success: true, data: null };
      }

      // Find or create company
      let company = await this.findCompanyByNameAndDomain(
        signatureData.companyName || '',
        domain
      );

      if (!company) {
        company = await this.createCompanyFromSignature(signatureData, domain);
      }

      // Update company with additional signature data
      if (signatureData.address || signatureData.website || signatureData.phone) {
        await this.updateCompanyFromSignature(company.id, signatureData);
      }

      const result: ExtractionResult = {
        company,
        signatureData,
        confidence: this.calculateExtractionConfidence(signatureData, domain),
        extractionMethod: signatureData.companyName ? 'signature' : 'domain'
      };

      logger.info('Extracted company from email signature', {
        companyId: company.id,
        companyName: company.name,
        confidence: result.confidence
      });

      return { success: true, data: result };
    });
  }

  /**
   * Process all contacts to extract companies (BDD: Process all contacts and populate companies)
   */
  async processAllContacts(): Promise<ServiceResult<{
    processed: number;
    companiesCreated: number;
    employmentsCreated: number;
    errors: string[];
  }>> {
    return withServiceErrorHandling(async () => {
      // Get contacts with emails
      const contacts = await this.db.dbAll(`
        SELECT DISTINCT c.*, ce.email 
        FROM contacts c 
        JOIN contact_emails ce ON c.id = ce.contact_id 
        WHERE ce.email IS NOT NULL AND ce.email != ''
        ORDER BY c.created_at DESC
      `);
      
      const results = {
        processed: 0,
        companiesCreated: 0,
        employmentsCreated: 0,
        errors: [] as string[]
      };

      logger.info(`Starting company extraction for ${contacts.length} contacts`);

      // Process in batches to avoid overwhelming the system
      const batchSize = 10;
      for (let i = 0; i < contacts.length; i += batchSize) {
        const batch = contacts.slice(i, i + batchSize);
        
        await Promise.all(batch.map(async (contact) => {
          try {
            const extractResult = await this.extractFromEmail(contact.email);
            
            if (extractResult.success && extractResult.data) {
              const company = extractResult.data;
              
              // Check if this is a new company
              const isNewCompany = await this.isNewlyCreatedCompany(company.id);
              if (isNewCompany) {
                results.companiesCreated++;
              }

              // Link contact to company
              const employmentResult = await this.linkContactToCompany(
                contact.id,
                company.id,
                {
                  role: contact.job_title,
                  isPrimary: true,
                  detectionMethod: 'email_domain'
                }
              );

              if (employmentResult.isNew) {
                results.employmentsCreated++;
              }

              results.processed++;
            } else {
              results.processed++;
            }
          } catch (error) {
            const errorMessage = `Contact ${contact.id}: ${error}`;
            results.errors.push(errorMessage);
            logger.warn('Failed to process contact', { 
              contactId: contact.id, 
              error 
            });
          }
        }));
      }

      logger.info('Company extraction completed', results);
      return { success: true, data: results };
    });
  }

  // ==================== Private Helper Methods ====================

  private extractDomain(email: string): string {
    return email.split('@')[1]?.toLowerCase() || '';
  }

  private parseEmailSignature(signature: string): EmailSignatureData {
    const data: EmailSignatureData = {};

    // Extract company name
    for (const pattern of this.SIGNATURE_PATTERNS.companyName) {
      const match = signature.match(pattern);
      if (match) {
        data.companyName = match[1].trim();
        break;
      }
    }

    // Extract job title
    for (const pattern of this.SIGNATURE_PATTERNS.jobTitle) {
      const match = signature.match(pattern);
      if (match) {
        data.jobTitle = match[1].trim();
        break;
      }
    }

    // Extract address
    for (const pattern of this.SIGNATURE_PATTERNS.address) {
      const match = signature.match(pattern);
      if (match) {
        data.address = match[1].trim();
        break;
      }
    }

    // Extract phone
    for (const pattern of this.SIGNATURE_PATTERNS.phone) {
      const match = signature.match(pattern);
      if (match) {
        data.phone = match[1].trim();
        break;
      }
    }

    // Extract website
    for (const pattern of this.SIGNATURE_PATTERNS.website) {
      const match = signature.match(pattern);
      if (match) {
        data.website = match[1].trim();
        if (!data.website.startsWith('http')) {
          data.website = `https://${data.website}`;
        }
        break;
      }
    }

    // Extract person name (usually first line)
    const lines = signature.split('\n').map(l => l.trim()).filter(l => l);
    if (lines.length > 0 && !data.personName) {
      const firstLine = lines[0];
      // Check if it looks like a name (not a company or title)
      if (!firstLine.match(/(?:Inc|LLC|Ltd|Corp|Company|Chief|Senior|Manager|Director)/i)) {
        data.personName = firstLine;
      }
    }

    return data;
  }

  private async findCompanyByDomain(domain: string): Promise<Company | null> {
    // First check by exact domain match
    let company = await this.db.dbGet<Company>(
      'SELECT * FROM companies WHERE LOWER(domain) = ? OR LOWER(website) LIKE ?',
      [domain, `%${domain}%`]
    );

    if (!company) {
      // Try to find by company name if it's a known mapping
      const knownName = this.DOMAIN_COMPANY_MAP.get(domain);
      if (knownName) {
        company = await this.db.dbGet<Company>(
          'SELECT * FROM companies WHERE LOWER(name) = ?',
          [knownName.toLowerCase()]
        );
      }
    }

    return company;
  }

  private async findCompanyByNameAndDomain(name: string, domain: string): Promise<Company | null> {
    if (!name) {
      return this.findCompanyByDomain(domain);
    }

    // Try exact name match first
    let company = await this.db.dbGet<Company>(
      'SELECT * FROM companies WHERE LOWER(name) = ? OR (LOWER(name) = ? AND LOWER(domain) = ?)',
      [name.toLowerCase(), name.toLowerCase(), domain]
    );

    if (!company) {
      // Try fuzzy name match
      company = await this.db.dbGet<Company>(
        'SELECT * FROM companies WHERE LOWER(name) LIKE ? AND (domain IS NULL OR LOWER(domain) = ?)',
        [`%${name.toLowerCase()}%`, domain]
      );
    }

    return company;
  }

  private async createCompanyFromDomain(domain: string): Promise<Company> {
    const companyName = this.inferCompanyName(domain);
    
    const company: Company = {
      id: crypto.randomUUID(),
      name: companyName,
      domain: domain,
      website: `https://${domain}`,
      confidence_score: this.calculateDomainConfidence(domain),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    await this.db.dbRun(`
      INSERT INTO companies 
      (id, name, domain, website, confidence_score, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [
      company.id,
      company.name,
      company.domain,
      company.website,
      company.confidence_score,
      company.created_at,
      company.updated_at
    ]);

    return company;
  }

  private async createCompanyFromSignature(
    signatureData: EmailSignatureData,
    domain: string
  ): Promise<Company> {
    const companyName = signatureData.companyName || this.inferCompanyName(domain);
    
    const company: Company = {
      id: crypto.randomUUID(),
      name: companyName,
      domain: domain,
      website: signatureData.website || `https://${domain}`,
      location: signatureData.address,
      confidence_score: this.calculateExtractionConfidence(signatureData, domain),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    await this.db.dbRun(`
      INSERT INTO companies 
      (id, name, domain, website, location, confidence_score, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      company.id,
      company.name,
      company.domain,
      company.website,
      company.location,
      company.confidence_score,
      company.created_at,
      company.updated_at
    ]);

    return company;
  }

  private async updateCompanyFromSignature(
    companyId: string,
    signatureData: EmailSignatureData
  ): Promise<void> {
    const updates: string[] = [];
    const values: any[] = [];

    if (signatureData.address) {
      updates.push('location = ?');
      values.push(signatureData.address);
    }

    if (signatureData.website) {
      updates.push('website = ?');
      values.push(signatureData.website);
    }

    if (updates.length > 0) {
      updates.push('updated_at = ?');
      values.push(new Date().toISOString());
      values.push(companyId);

      await this.db.dbRun(
        `UPDATE companies SET ${updates.join(', ')} WHERE id = ?`,
        values
      );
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
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  private calculateDomainConfidence(domain: string): number {
    // Higher confidence for known company domains
    if (this.DOMAIN_COMPANY_MAP.has(domain)) return 0.95;
    
    // Medium confidence for business-looking domains
    if (domain.includes('.co') || domain.includes('.corp') || domain.includes('.inc')) return 0.8;
    
    // Lower confidence for generic domains
    if (domain.includes('.com') || domain.includes('.net') || domain.includes('.org')) return 0.6;
    
    // Default confidence
    return 0.5;
  }

  private calculateExtractionConfidence(signatureData: EmailSignatureData, domain: string): number {
    let confidence = this.calculateDomainConfidence(domain);
    
    // Increase confidence based on extracted data
    if (signatureData.companyName) confidence += 0.2;
    if (signatureData.address) confidence += 0.1;
    if (signatureData.website) confidence += 0.1;
    if (signatureData.jobTitle) confidence += 0.05;
    
    return Math.min(0.98, confidence);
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
    // Check if employment already exists
    const existing = await this.db.dbGet<CompanyEmployment>(
      'SELECT * FROM people_companies WHERE contact_id = ? AND company_id = ?',
      [contactId, companyId]
    );

    if (existing) {
      return { employment: existing, isNew: false };
    }

    // If setting as primary, unset other primary employments
    if (options.isPrimary) {
      await this.db.dbRun(
        'UPDATE people_companies SET is_primary = 0 WHERE contact_id = ?',
        [contactId]
      );
    }

    const employment: CompanyEmployment = {
      id: crypto.randomUUID(),
      contact_id: contactId,
      company_id: companyId,
      role: options.role,
      is_primary: options.isPrimary || false,
      confidence_score: 0.8,
      detection_method: options.detectionMethod || 'email_domain',
      created_at: new Date().toISOString()
    };

    await this.db.dbRun(
      `INSERT INTO people_companies 
       (id, contact_id, company_id, role, is_primary, confidence_score, detection_method, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        employment.id,
        employment.contact_id,
        employment.company_id,
        employment.role,
        employment.is_primary ? 1 : 0,
        employment.confidence_score,
        employment.detection_method,
        employment.created_at
      ]
    );

    return { employment, isNew: true };
  }

  private async isNewlyCreatedCompany(companyId: string): Promise<boolean> {
    const company = await this.db.dbGet<Company>(
      'SELECT created_at FROM companies WHERE id = ?',
      [companyId]
    );

    if (!company) return false;

    // Consider it new if created in the last minute
    const createdAt = new Date(company.created_at).getTime();
    const now = Date.now();
    return (now - createdAt) < 60000; // 1 minute
  }
}