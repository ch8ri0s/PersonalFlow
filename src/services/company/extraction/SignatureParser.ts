import { logger } from '../../../utils/logger';
import { DomainProcessor } from './DomainProcessor';

/**
 * Email signature data interface
 */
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
 * SignatureParser - Email signature parsing and data extraction
 *
 * Extracted from CompanyExtractionService.ts (lines 544-606)
 * Handles parsing email signatures to extract company and contact information
 */
export class SignatureParser {
  // Patterns for email signature parsing
  private static readonly SIGNATURE_PATTERNS = {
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

  /**
   * Parses email signature to extract company and contact information
   */
  static parseEmailSignature(signature: string): EmailSignatureData {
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

  /**
   * Calculates extraction confidence based on signature data and domain
   */
  static calculateExtractionConfidence(signatureData: EmailSignatureData, domain: string): number {
    const analysis = DomainProcessor.calculateAdvancedConfidence(domain, signatureData);
    return analysis.score;
  }

  /**
   * Validates signature data quality
   */
  static validateSignatureData(signatureData: EmailSignatureData): {
    isValid: boolean;
    quality: 'high' | 'medium' | 'low';
    missingFields: string[];
  } {
    const missingFields: string[] = [];
    let qualityScore = 0;

    // Check for essential fields
    if (!signatureData.companyName) {
      missingFields.push('companyName');
    } else {
      qualityScore += 3;
    }

    if (!signatureData.personName) {
      missingFields.push('personName');
    } else {
      qualityScore += 2;
    }

    if (!signatureData.jobTitle) {
      missingFields.push('jobTitle');
    } else {
      qualityScore += 2;
    }

    // Check for additional fields
    if (signatureData.address) qualityScore += 1;
    if (signatureData.phone) qualityScore += 1;
    if (signatureData.website) qualityScore += 1;

    // Determine quality level
    let quality: 'high' | 'medium' | 'low';
    if (qualityScore >= 7) {
      quality = 'high';
    } else if (qualityScore >= 4) {
      quality = 'medium';
    } else {
      quality = 'low';
    }

    return {
      isValid: qualityScore >= 3, // Minimum viable signature
      quality,
      missingFields
    };
  }

  /**
   * Extracts and validates signature data with logging
   */
  static parseAndValidate(signature: string, context?: string): {
    data: EmailSignatureData;
    validation: ReturnType<typeof SignatureParser.validateSignatureData>;
  } {
    const data = this.parseEmailSignature(signature);
    const validation = this.validateSignatureData(data);

    if (validation.quality === 'low') {
      logger.warn('Low quality email signature detected', {
        context,
        missingFields: validation.missingFields,
        hasCompanyName: !!data.companyName
      });
    }

    return { data, validation };
  }
}