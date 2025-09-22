import { logger } from './logger';

/**
 * Input validation error for security issues
 */
export class DomainValidationError extends Error {
  constructor(message: string, public readonly invalidInput?: string) {
    super(message);
    this.name = 'DomainValidationError';
  }
}

export interface DomainAnalysis {
  primaryDomain: string;
  isSubdomain: boolean;
  subsidiaryInfo?: string;
  country?: string;
  businessIndicators: string[];
}

export interface ConfidenceAnalysis {
  score: number;
  factors: Record<string, number>;
  reasoning: string[];
}

export interface EmailSignatureData {
  companyName?: string;
  personName?: string;
  jobTitle?: string;
  address?: string;
  phone?: string;
  website?: string;
  additionalInfo?: Record<string, string>;
}

/**
 * Input validation utilities for security
 */
class InputValidator {
  // Maximum lengths to prevent DoS attacks
  private static readonly MAX_DOMAIN_LENGTH = 253;
  private static readonly MAX_EMAIL_LENGTH = 254;
  private static readonly MAX_SIGNATURE_LENGTH = 10000;

  // Security patterns to detect potential injection attacks
  private static readonly SECURITY_PATTERNS = [
    /<script/i,
    /javascript:/i,
    /vbscript:/i,
    /on\w+\s*=/i, // event handlers
    /data:text\/html/i,
    /eval\s*\(/i,
    /setTimeout\s*\(/i,
    /setInterval\s*\(/i,
    /function\s*\(/i,
    /__proto__/i,
    /constructor\s*\(/i,
    /prototype\s*\./i,
  ];

  // Valid domain character pattern (RFC compliant)
  private static readonly DOMAIN_PATTERN = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

  // Valid email pattern (basic RFC compliant)
  private static readonly EMAIL_PATTERN = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

  /**
   * Validate and sanitize domain input
   */
  static validateDomain(domain: string): string {
    if (!domain || typeof domain !== 'string') {
      throw new DomainValidationError('Domain must be a non-empty string');
    }

    const trimmed = domain.trim().toLowerCase();

    // Check length
    if (trimmed.length > this.MAX_DOMAIN_LENGTH) {
      throw new DomainValidationError(
        `Domain too long (${trimmed.length} > ${this.MAX_DOMAIN_LENGTH})`,
        trimmed.substring(0, 50) + '...'
      );
    }

    // Check for security patterns
    for (const pattern of this.SECURITY_PATTERNS) {
      if (pattern.test(trimmed)) {
        throw new DomainValidationError(
          `Potentially malicious content detected in domain: ${pattern.source}`,
          trimmed.substring(0, 50)
        );
      }
    }

    // Check domain format
    if (!this.DOMAIN_PATTERN.test(trimmed)) {
      throw new DomainValidationError(
        'Invalid domain format',
        trimmed.substring(0, 50)
      );
    }

    // Additional security checks
    if (trimmed.includes('..')) {
      throw new DomainValidationError('Domain cannot contain consecutive dots', trimmed);
    }

    if (trimmed.startsWith('-') || trimmed.endsWith('-')) {
      throw new DomainValidationError('Domain cannot start or end with hyphen', trimmed);
    }

    return trimmed;
  }

  /**
   * Validate and sanitize email input
   */
  static validateEmail(email: string): string {
    if (!email || typeof email !== 'string') {
      throw new DomainValidationError('Email must be a non-empty string');
    }

    const trimmed = email.trim().toLowerCase();

    // Check length
    if (trimmed.length > this.MAX_EMAIL_LENGTH) {
      throw new DomainValidationError(
        `Email too long (${trimmed.length} > ${this.MAX_EMAIL_LENGTH})`,
        trimmed.substring(0, 50) + '...'
      );
    }

    // Check for security patterns
    for (const pattern of this.SECURITY_PATTERNS) {
      if (pattern.test(trimmed)) {
        throw new DomainValidationError(
          `Potentially malicious content detected in email: ${pattern.source}`,
          trimmed.substring(0, 50)
        );
      }
    }

    // Check email format
    if (!this.EMAIL_PATTERN.test(trimmed)) {
      throw new DomainValidationError(
        'Invalid email format',
        trimmed.substring(0, 50)
      );
    }

    // Check for common email injection patterns
    if (trimmed.includes('\n') || trimmed.includes('\r')) {
      throw new DomainValidationError('Email cannot contain newlines', trimmed);
    }

    return trimmed;
  }

  /**
   * Validate and sanitize signature input
   */
  static validateSignature(signature: string): string {
    if (!signature || typeof signature !== 'string') {
      return '';
    }

    const trimmed = signature.trim();

    // Check length
    if (trimmed.length > this.MAX_SIGNATURE_LENGTH) {
      throw new DomainValidationError(
        `Signature too long (${trimmed.length} > ${this.MAX_SIGNATURE_LENGTH})`,
        trimmed.substring(0, 100) + '...'
      );
    }

    // Check for security patterns
    for (const pattern of this.SECURITY_PATTERNS) {
      if (pattern.test(trimmed)) {
        throw new DomainValidationError(
          `Potentially malicious content detected in signature: ${pattern.source}`,
          trimmed.substring(0, 100)
        );
      }
    }

    // Remove potentially dangerous characters while preserving functionality
    return trimmed
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '') // Remove control characters except \t, \n, \r
      .replace(/\s+/g, ' ') // Normalize whitespace
      .substring(0, this.MAX_SIGNATURE_LENGTH);
  }
}

/**
 * DomainAnalyzer - Utility for analyzing domains and extracting company information
 */
export class DomainAnalyzer {
  // Known domain mappings for common services that aren't companies
  private static readonly NON_COMPANY_DOMAINS = new Set([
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
  private static readonly DOMAIN_COMPANY_MAP = new Map([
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
  private static readonly INTERNATIONAL_DOMAINS = new Map([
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
  private static readonly BUSINESS_INDICATORS = {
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

  /**
   * Extract domain from email address with validation
   */
  static extractDomain(email: string): string {
    try {
      const validatedEmail = InputValidator.validateEmail(email);
      return validatedEmail.split('@')[1] || '';
    } catch (error) {
      logger.warn('Invalid email provided to extractDomain', {
        email: email?.substring(0, 50),
        error: error instanceof Error ? error.message : String(error)
      });
      return '';
    }
  }

  /**
   * Check if domain is a personal email provider
   */
  static isPersonalDomain(domain: string): boolean {
    try {
      const validatedDomain = InputValidator.validateDomain(domain);
      return this.NON_COMPANY_DOMAINS.has(validatedDomain);
    } catch (error) {
      logger.warn('Invalid domain provided to isPersonalDomain', {
        domain: domain?.substring(0, 50),
        error: error instanceof Error ? error.message : String(error)
      });
      return false;
    }
  }

  /**
   * Get known company name for domain
   */
  static getKnownCompanyName(domain: string): string | undefined {
    try {
      const validatedDomain = InputValidator.validateDomain(domain);
      return this.DOMAIN_COMPANY_MAP.get(validatedDomain);
    } catch (error) {
      logger.warn('Invalid domain provided to getKnownCompanyName', {
        domain: domain?.substring(0, 50),
        error: error instanceof Error ? error.message : String(error)
      });
      return undefined;
    }
  }

  /**
   * Analyze domain structure and characteristics
   */
  static analyzeDomain(domain: string): DomainAnalysis {
    try {
      const validatedDomain = InputValidator.validateDomain(domain);
      const parts = validatedDomain.split('.');
      const analysis: DomainAnalysis = {
        primaryDomain: validatedDomain,
        isSubdomain: false,
        businessIndicators: [],
        country: undefined,
        subsidiaryInfo: undefined,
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
    const domainText = validatedDomain.toLowerCase();
    for (const [level, indicators] of Object.entries(this.BUSINESS_INDICATORS)) {
      for (const indicator of indicators) {
        if (domainText.includes(indicator)) {
          analysis.businessIndicators.push(`${level}:${indicator}`);
        }
      }
    }

    return analysis;
    } catch (error) {
      logger.warn('Invalid domain provided to analyzeDomain', {
        domain: domain?.substring(0, 50),
        error: error instanceof Error ? error.message : String(error)
      });
      // Return default analysis for invalid domains
      return {
        primaryDomain: '',
        isSubdomain: false,
        businessIndicators: [],
        country: undefined,
        subsidiaryInfo: undefined,
      };
    }
  }

  /**
   * Calculate confidence score based on domain analysis and signature data
   */
  static calculateConfidence(
    domain: string,
    signatureData?: EmailSignatureData,
    contextualClues?: string[]
  ): ConfidenceAnalysis {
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

  /**
   * Infer company name from domain
   */
  static inferCompanyName(domain: string): string {
    try {
      const validatedDomain = InputValidator.validateDomain(domain);

      // Check known mappings first
      if (this.DOMAIN_COMPANY_MAP.has(validatedDomain)) {
        return this.DOMAIN_COMPANY_MAP.get(validatedDomain)!;
      }

      // Extract base name from domain
      const parts = validatedDomain.split('.');
      const baseName = parts[0];

      // Capitalize and clean up
      return baseName
        .split(/[-_]/)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
    } catch (error) {
      logger.warn('Invalid domain provided to inferCompanyName', {
        domain: domain?.substring(0, 50),
        error: error instanceof Error ? error.message : String(error)
      });
      return 'Unknown Company';
    }
  }
}

/**
 * EmailSignatureParser - Utility for parsing email signatures
 */
export class EmailSignatureParser {
  // Patterns for email signature parsing
  private static readonly SIGNATURE_PATTERNS = {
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

  /**
   * Parse email signature to extract company information
   */
  static parseSignature(signature: string): EmailSignatureData {
    try {
      const validatedSignature = InputValidator.validateSignature(signature);
      if (!validatedSignature) {
        return {};
      }

      const data: EmailSignatureData = {};

      // Extract company name
      for (const pattern of this.SIGNATURE_PATTERNS.companyName) {
        const match = validatedSignature.match(pattern);
        if (match && match[1]) {
          data.companyName = match[1].trim();
          break;
        }
      }

      // Extract job title
      for (const pattern of this.SIGNATURE_PATTERNS.jobTitle) {
        const match = validatedSignature.match(pattern);
        if (match && match[1]) {
          data.jobTitle = match[1].trim();
          break;
        }
      }

      // Extract address
      for (const pattern of this.SIGNATURE_PATTERNS.address) {
        const match = validatedSignature.match(pattern);
        if (match && match[1]) {
          data.address = match[1].trim();
          break;
        }
      }

      // Extract phone
      for (const pattern of this.SIGNATURE_PATTERNS.phone) {
        const match = validatedSignature.match(pattern);
        if (match && match[1]) {
          data.phone = match[1].trim();
          break;
        }
      }

      // Extract website
      for (const pattern of this.SIGNATURE_PATTERNS.website) {
        const match = validatedSignature.match(pattern);
        if (match && match[1]) {
          data.website = match[1].trim();
          if (!data.website.startsWith('http')) {
            data.website = `https://${data.website}`;
          }
          break;
        }
      }

      // Extract person name (usually first line)
      const lines = validatedSignature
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
    } catch (error) {
      logger.warn('Error parsing email signature', {
        error: error instanceof Error ? error.message : String(error),
        signatureLength: signature?.length || 0
      });
      return {};
    }
  }
}