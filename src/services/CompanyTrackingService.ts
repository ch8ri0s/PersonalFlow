import { logger } from '../utils/logger';
import type { Contact } from '../types/database';
import type { DatabaseService as DatabaseServiceType } from '../types/services';
import DatabaseService from './DatabaseService';
import AIService from './AIService';
import TransformersService from './TransformersService';
import crypto from 'crypto';

export interface Company {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  size?: string;
  location?: string;
  website?: string;
  linkedin?: string;
  description?: string;
  logo_url?: string;
  confidence_score?: number;
  created_at: string;
  updated_at: string;
}

export interface CompanyEmployment {
  id: string;
  contact_id: string;
  company_id: string;
  role?: string;
  start_date?: string;
  end_date?: string;
  is_primary: boolean;
  confidence_score?: number;
  detection_method: 'email_domain' | 'manual' | 'ai_inference' | 'linkedin';
  created_at: string;
}

export interface CompanyTrackingResult {
  company: Company;
  employment: CompanyEmployment;
  isNewCompany: boolean;
  isNewEmployment: boolean;
  confidence: number;
}

export interface SectorClusteringResult {
  company_id: string;
  sector: string;
  industry: string;
  confidence: number;
  reasoning: string;
}

/**
 * CompanyTrackingService - AI-powered company tracking and sector clustering
 */
export class CompanyTrackingService {
  private db: DatabaseServiceType;
  private aiService: AIService | null = null;
  private transformersService: TransformersService | null = null;
  private initialized = false;

  // Known domain mappings for common services that aren't companies
  private readonly NON_COMPANY_DOMAINS = new Set([
    'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com',
    'aol.com', 'protonmail.com', 'tutanota.com', 'fastmail.com',
    'yandex.com', 'mail.ru', 'qq.com', '163.com', 'sina.com'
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
    ['salesforce.com', 'Salesforce']
  ]);

  constructor(db?: DatabaseServiceType, aiService?: AIService, transformersService?: TransformersService) {
    if (!db) {
      throw new Error('DatabaseService is required for CompanyTrackingService');
    }
    this.db = db;
    this.aiService = aiService || null;
    this.transformersService = transformersService || null;
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      // Ensure database connection
      if (!this.db) {
        throw new Error('Database service not provided');
      }

      // Initialize AI services if available
      if (this.aiService) {
        await this.aiService.initialize();
      }

      if (this.transformersService) {
        await this.transformersService.initialize();
      }

      this.initialized = true;
      logger.info('CompanyTrackingService initialized successfully');
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to initialize CompanyTrackingService:', { message: err.message });
      throw error;
    }
  }

  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('CompanyTrackingService shutdown');
  }

  /**
   * Main method: Track company by email domain
   */
  async trackByDomain(email: string): Promise<CompanyTrackingResult | null> {
    try {
      await this.ensureInitialized();

      if (!email || !email.includes('@')) {
        logger.warn('Invalid email provided for company tracking:', { email });
        return null;
      }

      const domain = this.extractDomain(email);
      
      // Skip personal email domains
      if (this.NON_COMPANY_DOMAINS.has(domain)) {
        logger.info('Skipping personal email domain:', { domain });
        return null;
      }

      // Check if company already exists
      let company = await this.findCompanyByDomain(domain);
      let isNewCompany = false;

      if (!company) {
        // Create new company
        company = await this.createCompanyFromDomain(domain);
        isNewCompany = true;

        // Trigger AI sector clustering for new company
        if (this.aiService || this.transformersService) {
          try {
            await this.clusterCompanySector(company.id);
          } catch (error) {
            logger.warn('Failed to cluster company sector, continuing without it:', { error });
          }
        }
      }

      const result: CompanyTrackingResult = {
        company,
        employment: {
          id: '', // Will be set if employment is created
          contact_id: '',
          company_id: company.id,
          role: undefined,
          start_date: undefined,
          end_date: undefined,
          is_primary: false,
          confidence_score: this.calculateDomainConfidence(domain),
          detection_method: 'email_domain',
          created_at: new Date().toISOString()
        },
        isNewCompany,
        isNewEmployment: false,
        confidence: this.calculateDomainConfidence(domain)
      };

      return result;
    } catch (error) {
      const err = error as Error;
      logger.error('Error in trackByDomain:', { message: err.message, email });
      throw error;
    }
  }

  /**
   * Link a contact to a company (create employment record)
   */
  async linkContactToCompany(
    contactId: string, 
    companyId: string, 
    options: {
      role?: string;
      startDate?: string;
      endDate?: string;
      isPrimary?: boolean;
      detectionMethod?: CompanyEmployment['detection_method'];
    } = {}
  ): Promise<CompanyEmployment> {
    try {
      await this.ensureInitialized();

      // Check if employment already exists
      const existing = await this.db.dbGet(
        'SELECT * FROM people_companies WHERE contact_id = ? AND company_id = ?',
        [contactId, companyId]
      );

      if (existing) {
        logger.info('Employment relationship already exists:', { contactId, companyId });
        return this.mapToCompanyEmployment(existing);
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
        start_date: options.startDate,
        end_date: options.endDate,
        is_primary: options.isPrimary || false,
        confidence_score: 0.8, // Default confidence for manual linking
        detection_method: options.detectionMethod || 'manual',
        created_at: new Date().toISOString()
      };

      await this.db.dbRun(
        `INSERT INTO people_companies 
         (id, contact_id, company_id, role, start_date, end_date, is_primary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          employment.id,
          employment.contact_id,
          employment.company_id,
          employment.role,
          employment.start_date,
          employment.end_date,
          employment.is_primary ? 1 : 0,
          employment.created_at
        ]
      );

      logger.info('Created company employment:', { contactId, companyId });
      return employment;
    } catch (error) {
      const err = error as Error;
      logger.error('Error linking contact to company:', { message: err.message, contactId, companyId });
      throw error;
    }
  }

  /**
   * Process all contacts and populate companies based on email domains
   */
  async processAllContacts(): Promise<{
    processed: number;
    companiesCreated: number;
    employmentsCreated: number;
    errors: string[];
  }> {
    try {
      await this.ensureInitialized();

      // Get contacts with emails - need to join with contact_emails table since emails are now separate
      const contacts = await this.db.dbAll(`
        SELECT DISTINCT c.*, ce.email 
        FROM contacts c 
        JOIN contact_emails ce ON c.id = ce.contact_id 
        WHERE ce.email IS NOT NULL AND ce.email != ''
      `);
      
      let processed = 0;
      let companiesCreated = 0;
      let employmentsCreated = 0;
      const errors: string[] = [];

      logger.info(`Starting company tracking for ${contacts.length} contacts`);

      for (const contact of contacts) {
        try {
          const result = await this.trackByDomain(contact.email);
          
          if (result) {
            // Link contact to company
            const employment = await this.linkContactToCompany(contact.id, result.company.id, {
              role: contact.job_title,
              isPrimary: true,
              detectionMethod: 'email_domain'
            });

            if (result.isNewCompany) companiesCreated++;
            employmentsCreated++;
            processed++;

            logger.info('Processed contact:', { 
              contactId: contact.id, 
              email: contact.email, 
              company: result.company.name 
            });
          } else {
            processed++;
          }
        } catch (error) {
          const err = error as Error;
          errors.push(`Contact ${contact.id}: ${err.message}`);
          logger.warn('Failed to process contact:', { contactId: contact.id, error: err.message });
        }
      }

      const result = {
        processed,
        companiesCreated,
        employmentsCreated,
        errors
      };

      logger.info('Company tracking completed:', result);
      return result;
    } catch (error) {
      const err = error as Error;
      logger.error('Error in processAllContacts:', { message: err.message });
      throw error;
    }
  }

  /**
   * AI-powered company sector clustering
   */
  async clusterCompanySector(companyId: string): Promise<SectorClusteringResult | null> {
    try {
      await this.ensureInitialized();

      const company = await this.db.dbGet('SELECT * FROM companies WHERE id = ?', [companyId]);
      if (!company) {
        throw new Error(`Company not found: ${companyId}`);
      }

      let result: SectorClusteringResult | null = null;

      // Try AI services in order of preference
      if (this.aiService) {
        result = await this.clusterWithAIService(company);
      } else if (this.transformersService) {
        result = await this.clusterWithTransformers(company);
      }

      if (!result) {
        // Fallback to rule-based classification
        result = this.classifyCompanySector(company);
      }

      // Update company with sector information
      if (result) {
        await this.db.dbRun(
          'UPDATE companies SET industry = ?, sector = ?, updated_at = ? WHERE id = ?',
          [result.industry, result.sector, new Date().toISOString(), companyId]
        );

        logger.info('Updated company sector:', { 
          companyId, 
          sector: result.sector, 
          confidence: result.confidence 
        });
      }

      return result;
    } catch (error) {
      const err = error as Error;
      logger.error('Error in clusterCompanySector:', { message: err.message, companyId });
      throw error;
    }
  }

  // Private helper methods
  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }
  }

  private extractDomain(email: string): string {
    return email.split('@')[1]?.toLowerCase() || '';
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

  private async findCompanyByDomain(domain: string): Promise<Company | null> {
    try {
      // First check by exact domain match
      let company = await this.db.dbGet(
        'SELECT * FROM companies WHERE LOWER(website) LIKE ? OR LOWER(website) LIKE ?',
        [`%${domain}%`, `%${domain.replace('www.', '')}%`]
      );

      if (!company) {
        // Try to find by company name if it's a known mapping
        const knownName = this.DOMAIN_COMPANY_MAP.get(domain);
        if (knownName) {
          company = await this.db.dbGet(
            'SELECT * FROM companies WHERE LOWER(name) = ?',
            [knownName.toLowerCase()]
          );
        }
      }

      return company ? this.mapToCompany(company) : null;
    } catch (error) {
      const err = error as Error;
      logger.error('Error finding company by domain:', { message: err.message, domain });
      return null;
    }
  }

  private async createCompanyFromDomain(domain: string): Promise<Company> {
    try {
      const companyName = this.inferCompanyName(domain);
      
      const company: Company = {
        id: crypto.randomUUID(),
        name: companyName,
        domain: domain,
        website: `https://${domain}`,
        industry: undefined,
        sector: undefined,
        size: undefined,
        location: undefined,
        linkedin: undefined,
        description: undefined,
        logo_url: undefined,
        confidence_score: this.calculateDomainConfidence(domain),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      await this.db.dbRun(`
        INSERT INTO companies 
        (id, name, website, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `, [
        company.id,
        company.name,
        company.website,
        company.created_at,
        company.updated_at
      ]);

      logger.info('Created new company from domain:', { domain, companyName, companyId: company.id });
      return company;
    } catch (error) {
      const err = error as Error;
      logger.error('Error creating company from domain:', { message: err.message, domain });
      throw error;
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

  private classifyCompanySector(company: any): SectorClusteringResult {
    // Rule-based classification fallback
    const domain = company.domain || company.website || '';
    const name = (company.name || '').toLowerCase();

    let industry = 'Other';
    let sector = 'General';

    // Technology indicators
    if (name.includes('tech') || name.includes('software') || name.includes('app') || 
        name.includes('digital') || name.includes('data') || name.includes('ai') ||
        domain.includes('tech') || domain.includes('app') || domain.includes('dev')) {
      industry = 'Technology';
      sector = 'Software';
    }
    // Healthcare indicators
    else if (name.includes('health') || name.includes('medical') || name.includes('pharma') ||
             name.includes('bio') || name.includes('clinic') || name.includes('hospital')) {
      industry = 'Healthcare';
      sector = 'Medical Services';
    }
    // Finance indicators
    else if (name.includes('bank') || name.includes('finance') || name.includes('invest') ||
             name.includes('capital') || name.includes('fund') || name.includes('insurance')) {
      industry = 'Finance';
      sector = 'Financial Services';
    }
    // Consulting indicators
    else if (name.includes('consult') || name.includes('advisory') || name.includes('strategy')) {
      industry = 'Professional Services';
      sector = 'Consulting';
    }

    return {
      company_id: company.id,
      industry,
      sector,
      confidence: 0.3, // Low confidence for rule-based classification
      reasoning: 'Rule-based classification using company name and domain patterns'
    };
  }

  private mapToCompany(row: any): Company {
    return {
      id: row.id,
      name: row.name,
      domain: row.domain,
      industry: row.industry,
      sector: row.sector,
      size: row.size,
      location: row.location,
      website: row.website,
      linkedin: row.linkedin,
      description: row.description,
      logo_url: row.logo_url,
      confidence_score: row.confidence_score,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }

  private mapToCompanyEmployment(row: any): CompanyEmployment {
    return {
      id: row.id,
      contact_id: row.contact_id,
      company_id: row.company_id,
      role: row.role,
      start_date: row.start_date,
      end_date: row.end_date,
      is_primary: Boolean(row.is_primary),
      confidence_score: row.confidence_score,
      detection_method: row.detection_method || 'manual',
      created_at: row.created_at
    };
  }

  private async clusterWithAIService(company: any): Promise<SectorClusteringResult | null> {
    if (!this.aiService) return null;

    try {
      const prompt = `Analyze the following company and classify its industry sector:

Company Name: ${company.name}
Website: ${company.website || 'N/A'}
Domain: ${company.domain || 'N/A'}

Please provide:
1. Primary Industry (e.g., Technology, Healthcare, Finance, Manufacturing, etc.)
2. Specific Sector (e.g., Software, Biotechnology, Banking, Automotive, etc.)
3. Confidence level (0-1)
4. Brief reasoning

Format your response as JSON:
{
  "industry": "Technology",
  "sector": "Software",
  "confidence": 0.85,
  "reasoning": "Based on domain and company name patterns"
}`;

      const response = await this.aiService.generateResponse(prompt, {
        temperature: 0.3,
        maxTokens: 500,
        useLocal: true,
        metadata: {
          companyId: company.id,
          companyName: company.name,
          feature: 'company_tracking',
          operation: 'classify_sector',
          domain: company.domain || company.website
        },
        tags: ['company-analysis', 'sector-classification', 'business-intelligence']
      });

      if (!response.success || !response.data?.response) {
        return null;
      }
      
      // Parse JSON response
      const responseText = response.data.response;
      const jsonMatch = responseText.match(/```json\s*([\s\S]*?)\s*```/) || responseText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const result = JSON.parse(jsonMatch[1] || jsonMatch[0]);
        return {
          company_id: company.id,
          sector: result.sector,
          industry: result.industry,
          confidence: result.confidence,
          reasoning: result.reasoning
        };
      }
    } catch (error) {
      logger.warn('AI service sector clustering failed:', { error });
    }

    return null;
  }

  private async clusterWithTransformers(company: any): Promise<SectorClusteringResult | null> {
    if (!this.transformersService) return null;

    try {
      const prompt = `Classify this company: ${company.name} (${company.website || company.domain || ''})
      
Industry options: Technology, Healthcare, Finance, Manufacturing, Retail, Education, Energy, Transportation, Media, Real Estate, Other
      
Respond with industry name only.`;

      const response = await this.transformersService.generateText(prompt);
      const industry = response.trim();
      
      // Simple sector mapping based on industry
      const sectorMap = {
        'Technology': 'Software',
        'Healthcare': 'Medical Services',
        'Finance': 'Financial Services',
        'Manufacturing': 'Industrial',
        'Retail': 'Consumer Goods',
        'Education': 'Educational Services',
        'Energy': 'Energy & Utilities',
        'Transportation': 'Logistics',
        'Media': 'Media & Entertainment',
        'Real Estate': 'Real Estate'
      };

      return {
        company_id: company.id,
        industry: industry,
        sector: sectorMap[industry as keyof typeof sectorMap] || industry,
        confidence: 0.7,
        reasoning: 'Classified using local transformer model'
      };
    } catch (error) {
      logger.warn('Transformers sector clustering failed:', { error });
    }

    return null;
  }

  /**
   * Batch process all companies for AI sector clustering
   */
  async batchClusterSectors(): Promise<{
    processed: number;
    clustered: number;
    errors: string[];
  }> {
    try {
      await this.ensureInitialized();

      // Get all companies without proper sector classification
      // This includes NULL/empty values AND companies stuck with "Other/General" fallback classification
      const companies = await this.db.dbAll(`
        SELECT * FROM companies 
        WHERE (industry IS NULL OR industry = '' OR industry = 'Other' OR
               sector IS NULL OR sector = '' OR sector = 'General')
        ORDER BY created_at DESC
      `);

      let processed = 0;
      let clustered = 0;
      const errors: string[] = [];

      logger.info(`Starting AI sector clustering for ${companies.length} companies`);

      for (const company of companies) {
        try {
          const result = await this.clusterCompanySector(company.id);
          processed++;

          if (result) {
            clustered++;
            logger.info('Clustered company sector:', { 
              companyId: company.id, 
              name: company.name,
              industry: result.industry,
              sector: result.sector 
            });
          }
        } catch (error) {
          const err = error as Error;
          errors.push(`Company ${company.id}: ${err.message}`);
          logger.warn('Failed to cluster company sector:', { companyId: company.id, error: err.message });
        }
      }

      const result = {
        processed,
        clustered,
        errors
      };

      logger.info('AI sector clustering completed:', result);
      return result;
    } catch (error) {
      const err = error as Error;
      logger.error('Error in batchClusterSectors:', { message: err.message });
      throw error;
    }
  }

  /**
   * Get contact's company employment history
   */
  async getContactCompanyHistory(contactId: string): Promise<Array<{
    company: Company;
    employment: CompanyEmployment;
  }>> {
    try {
      await this.ensureInitialized();

      const employments = await this.db.dbAll(`
        SELECT 
          pc.*,
          c.id as company_id,
          c.name as company_name,
          c.domain as company_domain,
          c.industry as company_industry,
          c.sector as company_sector,
          c.size as company_size,
          c.location as company_location,
          c.website as company_website,
          c.linkedin as company_linkedin,
          c.description as company_description,
          c.logo_url as company_logo_url,
          c.confidence_score as company_confidence_score,
          c.created_at as company_created_at,
          c.updated_at as company_updated_at
        FROM people_companies pc
        JOIN companies c ON pc.company_id = c.id
        WHERE pc.contact_id = ?
        ORDER BY pc.is_primary DESC, pc.created_at DESC
      `, [contactId]);

      return employments.map(row => ({
        company: {
          id: row.company_id,
          name: row.company_name,
          domain: row.company_domain,
          industry: row.company_industry,
          sector: row.company_sector,
          size: row.company_size,
          location: row.company_location,
          website: row.company_website,
          linkedin: row.company_linkedin,
          description: row.company_description,
          logo_url: row.company_logo_url,
          confidence_score: row.company_confidence_score,
          created_at: row.company_created_at,
          updated_at: row.company_updated_at
        },
        employment: this.mapToCompanyEmployment(row)
      }));
    } catch (error) {
      const err = error as Error;
      logger.error('Error getting contact company history:', { message: err.message, contactId });
      throw error;
    }
  }
}

export default CompanyTrackingService;
