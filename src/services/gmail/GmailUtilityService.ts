import { logger } from '../../utils/logger';

/**
 * GmailUtilityService - Email parsing and utility functions
 */
export class GmailUtilityService {
  
  /**
   * Extract email address from string that might contain name and email
   */
  extractEmail(emailString: string): string {
    if (!emailString) return '';
    
    // Handle format: "Name <email@domain.com>"
    const emailMatch = emailString.match(/<([^>]+)>/);
    if (emailMatch) {
      return emailMatch[1];
    }
    
    // Handle plain email format
    const plainEmailMatch = emailString.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/);
    if (plainEmailMatch) {
      return plainEmailMatch[0];
    }
    
    return emailString;
  }

  /**
   * Extract name from email string
   */
  extractName(emailString: string): string {
    if (!emailString) return '';
    
    // Handle format: "Name <email@domain.com>"
    const nameMatch = emailString.match(/^([^<]+)<?/);
    if (nameMatch) {
      const name = nameMatch[1].trim();
      // If it's just an email address, extract from email
      if (name.includes('@')) {
        return this.extractNameFromEmail(name);
      }
      return name.replace(/"/g, ''); // Remove quotes
    }
    
    // If it's just an email, extract name from email part
    return this.extractNameFromEmail(emailString);
  }

  /**
   * Extract name from email address
   */
  private extractNameFromEmail(email: string): string {
    const emailPart = email.split('@')[0];
    
    // Split by common separators and capitalize
    return emailPart
      .split(/[._-]/)
      .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ');
  }

  /**
   * Extract domain from email
   */
  extractDomain(email: string): string {
    if (!email || !email.includes('@')) return '';
    return email.split('@')[1];
  }

  /**
   * Extract company from email domain
   */
  extractCompanyFromDomain(domain: string): string {
    if (!domain) return '';
    
    // Remove common TLDs and subdomains
    const cleanDomain = domain
      .replace(/^(www\.|mail\.|smtp\.|pop\.|imap\.)/, '')
      .replace(/\.(com|org|net|edu|gov|co\.uk|co\.au|de|fr|jp|cn)$/, '');
    
    // Capitalize and format
    return cleanDomain
      .split('.')
      .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ');
  }

  /**
   * Normalize email address
   */
  normalizeEmail(email: string): string {
    return this.extractEmail(email).toLowerCase().trim();
  }

  /**
   * Check if email is valid format
   */
  isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  /**
   * Extract phone numbers from text
   */
  extractPhoneNumbers(text: string): string[] {
    const phoneRegex = /(\+?[\d\s\-\(\)\.]{10,})/g;
    const matches = text.match(phoneRegex) || [];
    
    return matches
      .map(phone => phone.trim())
      .filter(phone => {
        // Basic validation - should have at least 10 digits
        const digits = phone.replace(/\D/g, '');
        return digits.length >= 10;
      });
  }

  /**
   * Extract company from email signature
   */
  extractCompanyFromSignature(signature: string): string | null {
    if (!signature) return null;
    
    // Common patterns for company names in signatures
    const patterns = [
      /(?:at|@|from)\s+([A-Z][A-Za-z\s&,.-]+(?:Inc|LLC|Ltd|Corp|Company|Co\.|Corporation))/i,
      /([A-Z][A-Za-z\s&,.-]+(?:Inc|LLC|Ltd|Corp|Company|Co\.|Corporation))/i,
      /^([A-Z][A-Za-z\s&,.-]+)\s*$/m
    ];
    
    for (const pattern of patterns) {
      const match = signature.match(pattern);
      if (match && match[1]) {
        const company = match[1].trim();
        // Filter out common false positives
        if (!this.isCommonFalsePositive(company)) {
          return company;
        }
      }
    }
    
    return null;
  }

  /**
   * Check if extracted text is likely a false positive for company name
   */
  private isCommonFalsePositive(text: string): boolean {
    const falsePositives = [
      'best regards',
      'thank you',
      'sincerely',
      'kind regards',
      'yours truly',
      'confidential',
      'disclaimer',
      'privacy'
    ];
    
    return falsePositives.some(fp => 
      text.toLowerCase().includes(fp.toLowerCase())
    );
  }

  /**
   * Extract title/position from email signature
   */
  extractTitleFromSignature(signature: string): string | null {
    if (!signature) return null;
    
    // Common title patterns
    const titlePatterns = [
      /(?:^|\n)([A-Z][a-z\s]*(?:Manager|Director|Executive|Officer|Engineer|Developer|Analyst|Specialist|Coordinator|Assistant|Representative|Consultant|Advisor))/m,
      /(?:^|\n)([A-Z][a-z\s]*(?:VP|CEO|CTO|CFO|CMO|COO|President|Founder))/m
    ];
    
    for (const pattern of titlePatterns) {
      const match = signature.match(pattern);
      if (match && match[1]) {
        return match[1].trim();
      }
    }
    
    return null;
  }

  /**
   * Clean and format name
   */
  formatName(name: string): string {
    if (!name) return '';
    
    return name
      .trim()
      .replace(/\s+/g, ' ')
      .split(' ')
      .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ');
  }

  /**
   * Parse date from various formats
   */
  parseDate(dateString: string): Date | null {
    if (!dateString) return null;
    
    try {
      const date = new Date(dateString);
      return isNaN(date.getTime()) ? null : date;
    } catch (error) {
      logger.warn('Failed to parse date:', { dateString, error });
      return null;
    }
  }

  /**
   * Generate unique ID for contact suggestion
   */
  generateContactId(email: string, source: 'gmail' | 'calendar'): string {
    const normalizedEmail = this.normalizeEmail(email);
    return `${source}_${Buffer.from(normalizedEmail).toString('base64').slice(0, 16)}`;
  }

  /**
   * Sanitize text for logging (remove sensitive info)
   */
  sanitizeForLog(text: string): string {
    if (!text) return '';
    
    return text
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL]')
      .replace(/\+?[\d\s\-\(\)\.]{10,}/g, '[PHONE]')
      .slice(0, 100); // Limit length
  }

  /**
   * Check if string contains PII that should be redacted
   */
  containsPII(text: string): boolean {
    const piiPatterns = [
      /\b\d{3}-\d{2}-\d{4}\b/, // SSN
      /\b\d{4}\s?\d{4}\s?\d{4}\s?\d{4}\b/, // Credit card
      /\b\d{3}-\d{3}-\d{4}\b/ // Phone
    ];
    
    return piiPatterns.some(pattern => pattern.test(text));
  }

  /**
   * Truncate text to specified length with ellipsis
   */
  truncate(text: string, maxLength: number = 100): string {
    if (!text || text.length <= maxLength) return text;
    return text.slice(0, maxLength - 3) + '...';
  }

  /**
   * Calculate similarity between two strings (basic Levenshtein distance)
   */
  calculateStringSimilarity(str1: string, str2: string): number {
    if (!str1 || !str2) return 0;
    
    const len1 = str1.length;
    const len2 = str2.length;
    
    if (len1 === 0) return len2;
    if (len2 === 0) return len1;
    
    const matrix: number[][] = [];
    
    // Initialize matrix
    for (let i = 0; i <= len1; i++) {
      matrix[i] = [i];
    }
    for (let j = 0; j <= len2; j++) {
      matrix[0][j] = j;
    }
    
    // Fill matrix
    for (let i = 1; i <= len1; i++) {
      for (let j = 1; j <= len2; j++) {
        const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
        matrix[i][j] = Math.min(
          matrix[i - 1][j] + 1,     // deletion
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j - 1] + cost // substitution
        );
      }
    }
    
    const distance = matrix[len1][len2];
    const maxLength = Math.max(len1, len2);
    return 1 - (distance / maxLength);
  }
}