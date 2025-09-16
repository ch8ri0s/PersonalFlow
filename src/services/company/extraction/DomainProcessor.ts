import { logger } from '../../../utils/logger';

/**
 * Domain analysis results interface
 */
export interface DomainAnalysis {
  primaryDomain: string;
  isSubdomain: boolean;
  subsidiaryInfo?: string;
  country?: string;
  businessIndicators: string[];
}

/**
 * Confidence calculation results
 */
export interface ConfidenceAnalysis {
  score: number;
  factors: Record<string, number>;
  reasoning: string[];
}

/**
 * DomainProcessor - Domain analysis, inference, and confidence scoring
 *
 * Extracted from CompanyExtractionService.ts (lines 415-463, 742-767)
 * Handles domain processing, company name inference, and confidence calculation
 */
export class DomainProcessor {
  // Known domain mappings for common services that aren't companies
  private static readonly NON_COMPANY_DOMAINS = new Set([
    'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com',
    'aol.com', 'protonmail.com', 'tutanota.com', 'fastmail.com',
    'yandex.com', 'mail.ru', 'qq.com', '163.com', 'sina.com',
    'live.com', 'msn.com', 'me.com', 'mac.com'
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
    ['x.com', 'X (formerly Twitter)']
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
    ['cl', 'Chile']
  ]);

  // Business domain indicators for confidence scoring
  private static readonly BUSINESS_INDICATORS = {
    high: new Set(['corp', 'inc', 'llc', 'ltd', 'company', 'co', 'group', 'enterprises']),
    medium: new Set(['tech', 'technologies', 'solutions', 'services', 'systems', 'software']),
    low: new Set(['consulting', 'partners', 'associates', 'ventures', 'capital'])
  };

  /**
   * Checks if domain is a personal email service
   */
  static isPersonalDomain(domain: string): boolean {
    return this.NON_COMPANY_DOMAINS.has(domain.toLowerCase());
  }

  /**
   * Enhanced domain analysis with subsidiary detection
   */
  static analyzeDomain(domain: string): DomainAnalysis {
    const parts = domain.split('.');
    const analysis: DomainAnalysis = {
      primaryDomain: domain,
      isSubdomain: false,
      businessIndicators: []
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
    for (const [level, indicators] of Object.entries(this.BUSINESS_INDICATORS)) {
      for (const indicator of indicators) {
        if (domainText.includes(indicator)) {
          analysis.businessIndicators.push(`${level}:${indicator}`);
        }
      }
    }

    return analysis;
  }

  /**
   * Infers company name from domain
   */
  static inferCompanyName(domain: string): string {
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

  /**
   * Advanced confidence scoring combining multiple factors
   */
  static calculateAdvancedConfidence(
    domain: string,
    signatureData?: any,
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
      const highCount = domainAnalysis.businessIndicators.filter(i => i.startsWith('high:')).length;
      const mediumCount = domainAnalysis.businessIndicators.filter(i => i.startsWith('medium:')).length;
      factors.businessIndicators = Math.min(0.8, 0.3 + (highCount * 0.25) + (mediumCount * 0.15));
      reasoning.push(`Business indicators found: ${domainAnalysis.businessIndicators.join(', ')}`);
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
    const factorSum = Object.values(factors).reduce((sum, value) => sum + value, 0);
    const finalScore = Math.min(0.98, Math.max(0.1, baseConfidence + factorSum));

    return {
      score: finalScore,
      factors,
      reasoning
    };
  }

  /**
   * Calculates domain-specific confidence score
   */
  static calculateDomainConfidence(domain: string): number {
    const analysis = this.calculateAdvancedConfidence(domain);
    return analysis.score;
  }
}