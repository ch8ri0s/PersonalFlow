import { DomainProcessor, ConfidenceAnalysis } from '../extraction/DomainProcessor';
import { EmailSignatureData } from '../extraction/SignatureParser';

/**
 * Confidence scoring context
 */
export interface ConfidenceContext {
  domain?: string;
  signatureData?: EmailSignatureData;
  contextualClues?: string[];
  existingCompanyData?: any;
  detectionMethod?: string;
}

/**
 * Confidence breakdown for analysis
 */
export interface ConfidenceBreakdown {
  total: number;
  factors: {
    domain?: number;
    signature?: number;
    contextual?: number;
    detection?: number;
    existing?: number;
  };
  reasoning: string[];
  reliability: 'high' | 'medium' | 'low';
}

/**
 * ConfidenceScorer - Advanced confidence calculation algorithms
 *
 * Extracted and enhanced from CompanyExtractionService.ts
 * Provides sophisticated confidence scoring for various company extraction scenarios
 */
export class ConfidenceScorer {
  /**
   * Calculates confidence score for company extraction
   */
  static calculateExtractionConfidence(context: ConfidenceContext): ConfidenceBreakdown {
    if (!context.domain) {
      return this.createLowConfidenceResult('No domain provided');
    }

    const analysis = DomainProcessor.calculateAdvancedConfidence(
      context.domain,
      context.signatureData,
      context.contextualClues
    );

    return this.buildConfidenceBreakdown(analysis, context);
  }

  /**
   * Calculates confidence for domain-only extraction
   */
  static calculateDomainConfidence(domain: string): ConfidenceBreakdown {
    if (!domain) {
      return this.createLowConfidenceResult('No domain provided');
    }

    const analysis = DomainProcessor.calculateAdvancedConfidence(domain);
    return this.buildConfidenceBreakdown(analysis, { domain });
  }

  /**
   * Calculates confidence for signature-based extraction
   */
  static calculateSignatureConfidence(
    signatureData: EmailSignatureData,
    domain: string
  ): ConfidenceBreakdown {
    const analysis = DomainProcessor.calculateAdvancedConfidence(domain, signatureData);
    return this.buildConfidenceBreakdown(analysis, { domain, signatureData });
  }

  /**
   * Adjusts confidence based on detection method
   */
  static adjustForDetectionMethod(
    baseConfidence: number,
    detectionMethod: string
  ): { adjustedScore: number; adjustment: number; reasoning: string } {
    let adjustment = 0;
    let reasoning = '';

    switch (detectionMethod) {
      case 'manual':
        adjustment = 0.1;
        reasoning = 'Manual verification increases confidence';
        break;
      case 'ai_inference':
        adjustment = -0.05;
        reasoning = 'AI inference may introduce uncertainty';
        break;
      case 'linkedin':
        adjustment = 0.05;
        reasoning = 'LinkedIn verification adds reliability';
        break;
      case 'email_domain':
        adjustment = 0;
        reasoning = 'Standard email domain extraction';
        break;
      default:
        adjustment = -0.1;
        reasoning = 'Unknown detection method reduces confidence';
    }

    const adjustedScore = Math.min(0.98, Math.max(0.1, baseConfidence + adjustment));

    return { adjustedScore, adjustment, reasoning };
  }

  /**
   * Calculates confidence based on existing company data quality
   */
  static calculateDataQualityConfidence(companyData: any): ConfidenceBreakdown {
    const factors: Record<string, number> = {};
    const reasoning: string[] = [];
    let total = 0.5; // Base confidence

    // Check for essential fields
    if (companyData.name) {
      factors.name = 0.2;
      reasoning.push('Company name present');
    } else {
      factors.name = -0.3;
      reasoning.push('Missing company name');
    }

    if (companyData.domain) {
      factors.domain = 0.15;
      reasoning.push('Domain information available');
    }

    if (companyData.website) {
      factors.website = 0.1;
      reasoning.push('Website URL available');
    }

    // Check for enrichment data
    if (companyData.industry && companyData.industry !== 'Other') {
      factors.industry = 0.1;
      reasoning.push('Industry classification available');
    }

    if (companyData.location) {
      factors.location = 0.08;
      reasoning.push('Location information available');
    }

    if (companyData.employees && companyData.employees > 0) {
      factors.employees = 0.07;
      reasoning.push('Employee count information');
    }

    // Check for advanced data
    if (companyData.description && companyData.description.length > 50) {
      factors.description = 0.1;
      reasoning.push('Detailed company description');
    }

    if (companyData.linkedin) {
      factors.linkedin = 0.05;
      reasoning.push('LinkedIn profile linked');
    }

    if (companyData.founded) {
      factors.founded = 0.03;
      reasoning.push('Founding year available');
    }

    // Calculate total
    const factorSum = Object.values(factors).reduce((sum, value) => sum + value, 0);
    total = Math.min(0.95, Math.max(0.1, total + factorSum));

    return {
      total,
      factors: { existing: total },
      reasoning,
      reliability: this.determineReliability(total)
    };
  }

  /**
   * Combines multiple confidence scores
   */
  static combineConfidenceScores(scores: {
    extraction?: number;
    dataQuality?: number;
    verification?: number;
    weights?: { extraction?: number; dataQuality?: number; verification?: number };
  }): ConfidenceBreakdown {
    const weights = {
      extraction: 0.5,
      dataQuality: 0.3,
      verification: 0.2,
      ...scores.weights
    };

    let total = 0;
    const factors: Record<string, number> = {};
    const reasoning: string[] = [];

    if (scores.extraction !== undefined) {
      factors.extraction = scores.extraction * weights.extraction!;
      total += factors.extraction;
      reasoning.push(`Extraction confidence: ${(scores.extraction * 100).toFixed(1)}%`);
    }

    if (scores.dataQuality !== undefined) {
      factors.existing = scores.dataQuality * weights.dataQuality!;
      total += factors.existing;
      reasoning.push(`Data quality: ${(scores.dataQuality * 100).toFixed(1)}%`);
    }

    if (scores.verification !== undefined) {
      factors.detection = scores.verification * weights.verification!;
      total += factors.detection;
      reasoning.push(`Verification confidence: ${(scores.verification * 100).toFixed(1)}%`);
    }

    return {
      total: Math.min(0.98, Math.max(0.1, total)),
      factors,
      reasoning,
      reliability: this.determineReliability(total)
    };
  }

  /**
   * Builds confidence breakdown from domain analysis
   */
  private static buildConfidenceBreakdown(
    analysis: ConfidenceAnalysis,
    context: ConfidenceContext
  ): ConfidenceBreakdown {
    const factors: Record<string, number> = {};

    // Map domain analysis factors
    if (analysis.factors.knownDomain) {
      factors.domain = analysis.factors.knownDomain;
    } else if (analysis.factors.businessIndicators) {
      factors.domain = analysis.factors.businessIndicators;
    }

    // Map signature factors
    const signatureFactors = [
      'signatureName',
      'signatureAddress',
      'signatureWebsite',
      'signaturePhone'
    ];
    const signatureTotal = signatureFactors.reduce((sum, factor) => {
      return sum + (analysis.factors[factor] || 0);
    }, 0);

    if (signatureTotal > 0) {
      factors.signature = signatureTotal;
    }

    // Map contextual factors
    if (analysis.factors.contextual) {
      factors.contextual = analysis.factors.contextual;
    }

    return {
      total: analysis.score,
      factors,
      reasoning: analysis.reasoning,
      reliability: this.determineReliability(analysis.score)
    };
  }

  /**
   * Creates a low confidence result with explanation
   */
  private static createLowConfidenceResult(reason: string): ConfidenceBreakdown {
    return {
      total: 0.1,
      factors: {},
      reasoning: [reason],
      reliability: 'low'
    };
  }

  /**
   * Determines reliability level based on confidence score
   */
  private static determineReliability(score: number): 'high' | 'medium' | 'low' {
    if (score >= 0.8) return 'high';
    if (score >= 0.6) return 'medium';
    return 'low';
  }
}