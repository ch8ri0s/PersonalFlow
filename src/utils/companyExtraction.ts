// SPDX-License-Identifier: EUPL-1.2
/**
 * Company Extraction Utilities
 *
 * Utility functions for extracting company names from various sources:
 * - Email domains
 * - Job titles
 * - LinkedIn URLs
 * - Bio/notes text
 * - Company name normalization and similarity matching
 */

// Personal email domains that should be filtered out
const PERSONAL_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'icloud.com',
  'aol.com',
  'protonmail.com',
  'me.com',
  'live.com',
  'msn.com',
  'comcast.net',
  'verizon.net',
  'att.net',
  'proton.me',
  'tutanota.com',
  'zoho.com',
  'yandex.com',
  'mail.com',
  'gmx.com',
  'fastmail.com',
]);

/**
 * Extract company name from email domain
 * Filters out personal email providers
 */
export function extractCompanyFromEmailDomain(
  email: string | undefined
): { name: string; domain: string; confidence: number } | null {
  if (!email || !email.includes('@')) {
    return null;
  }

  const domain = email.split('@')[1].toLowerCase();

  // Filter out personal email providers
  if (PERSONAL_EMAIL_DOMAINS.has(domain)) {
    return null;
  }

  // Extract company name from domain
  const companyName = domain
    .replace(/\.(com|org|net|edu|gov|co\.uk|co|io|ai|ly|app|dev)$/, '')
    .split('.')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

  return {
    name: companyName,
    domain,
    confidence: 0.85,
  };
}

/**
 * Extract company name from job title
 * Supports patterns: "at Company", "@ Company", "Company, Role", "- Company", "for Company"
 */
export function extractCompanyFromJobTitle(
  jobTitle: string | undefined
): string | null {
  if (!jobTitle) {
    return null;
  }

  // Pattern 1: "at Company" or "@ Company"
  const atPattern = /(?:at|@)\s+([^,()]+?)(?:\s*[(,]|$)/i;
  const atMatch = jobTitle.match(atPattern);
  if (atMatch) {
    return atMatch[1].trim();
  }

  // Pattern 2: "Company, Role" (company comes first)
  const commaPattern = /^([^,]+),\s*/;
  const commaMatch = jobTitle.match(commaPattern);
  if (commaMatch && commaMatch[1].length > 2) {
    return commaMatch[1].trim();
  }

  // Pattern 3: "- Company" or "for Company"
  const dashForPattern = /(?:-|for)\s+([^,()]+?)(?:\s*[(,]|$)/i;
  const dashForMatch = jobTitle.match(dashForPattern);
  if (dashForMatch) {
    return dashForMatch[1].trim();
  }

  return null;
}

/**
 * Extract company names from bio/notes text
 * Finds patterns like "work at Company", "founder of Company", etc.
 */
export function extractCompaniesFromText(text: string | undefined): string[] {
  if (!text) {
    return [];
  }

  const companies: Set<string> = new Set();

  extractAtPatternCompanies(text, companies);
  extractOfPatternCompanies(text, companies);
  extractWorkAtPatternCompanies(text, companies);
  extractKnownCompanyNames(text, companies);

  return Array.from(companies);
}

/**
 * Extract companies matching "at Company" pattern
 */
function extractAtPatternCompanies(text: string, companies: Set<string>): void {
  const atPattern =
    /(?:at|@)\s+([A-Z][A-Za-z0-9&'.-\s]+?)(?:\s+(?:as|and|,|\.|\)|$))/gi;
  let match;
  while ((match = atPattern.exec(text)) !== null) {
    const company = match[1].trim();
    if (company && company.length > 1) {
      companies.add(company);
    }
  }
}

/**
 * Extract companies matching "of Company" pattern
 */
function extractOfPatternCompanies(text: string, companies: Set<string>): void {
  const ofPattern =
    /(?:of|for)\s+([A-Z][A-Za-z0-9&'.-\s]+?)(?:\s+(?:as|and|,|\.|\)|$))/gi;
  let match;
  while ((match = ofPattern.exec(text)) !== null) {
    const company = match[1].trim();
    if (
      company &&
      company.length > 1 &&
      !company.match(/^(the|a|an|this|that|these|those)$/i)
    ) {
      companies.add(company);
    }
  }
}

/**
 * Extract companies matching "work at" pattern
 */
function extractWorkAtPatternCompanies(
  text: string,
  companies: Set<string>
): void {
  const workAtPattern =
    /work(?:ed|ing|s)?\s+at\s+([A-Z][A-Za-z0-9&'.-\s]+?)(?:\s+(?:as|and|,|\.|\)|$))/gi;
  let match;
  while ((match = workAtPattern.exec(text)) !== null) {
    const company = match[1].trim();
    if (company && company.length > 1) {
      companies.add(company);
    }
  }
}

/**
 * Extract known company names from text
 */
function extractKnownCompanyNames(text: string, companies: Set<string>): void {
  const singleCapPattern = /\b([A-Z][a-z]+(?:&[A-Z])?)\b/g;
  const knownCompanies =
    /^(Google|Facebook|Netflix|Amazon|Microsoft|Apple|IBM|Oracle|Tesla|Netflix|Adobe|Salesforce)$/;

  let match;
  while ((match = singleCapPattern.exec(text)) !== null) {
    const word = match[1];
    if (word.match(knownCompanies)) {
      companies.add(word);
    }
  }
}

/**
 * Normalize company name for comparison
 * Removes common suffixes, converts to lowercase, removes punctuation
 */
export function normalizeCompanyName(name: string): string {
  if (!name) {
    return '';
  }

  return (
    name
      // Remove "& Co." pattern first (before removing standalone &)
      .replace(/\s+&\s+Co.?$/i, '')
      // Remove common suffixes
      .replace(
        /\s+(Inc.?|Corp.?|Corporation|LLC|Ltd.?|Limited|LP|LLP|PLC)$/i,
        ''
      )
      // Remove standalone "&" at the end
      .replace(/\s+&\s*$/, '')
      // Remove extra whitespace
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/**
 * Calculate similarity between two company names using Levenshtein distance
 * Returns a score between 0 (no match) and 1 (exact match)
 */
export function calculateCompanySimilarity(
  name1: string,
  name2: string
): number {
  if (!name1 || !name2) {
    return 0;
  }

  // Normalize both names for comparison
  const normalized1 = normalizeCompanyName(name1).toLowerCase();
  const normalized2 = normalizeCompanyName(name2).toLowerCase();

  // Exact match after normalization
  if (normalized1 === normalized2) {
    return 1.0;
  }

  // Check if one name contains the other (high similarity)
  if (normalized1.includes(normalized2) || normalized2.includes(normalized1)) {
    const longerLength = Math.max(normalized1.length, normalized2.length);
    const shorterLength = Math.min(normalized1.length, normalized2.length);
    return shorterLength / longerLength;
  }

  // Calculate Levenshtein distance
  const distance = levenshteinDistance(normalized1, normalized2);
  const maxLength = Math.max(normalized1.length, normalized2.length);

  // Convert distance to similarity score (0-1)
  return 1 - distance / maxLength;
}

/**
 * Levenshtein distance algorithm
 * Calculates the minimum number of single-character edits required to change one string into another
 */
function levenshteinDistance(str1: string, str2: string): number {
  const len1 = str1.length;
  const len2 = str2.length;

  // Create a 2D array for dynamic programming
  const matrix: number[][] = Array(len1 + 1)
    .fill(null)
    .map(() => Array(len2 + 1).fill(0));

  // Initialize first column and row
  for (let i = 0; i <= len1; i++) {
    matrix[i][0] = i;
  }
  for (let j = 0; j <= len2; j++) {
    matrix[0][j] = j;
  }

  // Fill the matrix
  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1, // Deletion
        matrix[i][j - 1] + 1, // Insertion
        matrix[i - 1][j - 1] + cost // Substitution
      );
    }
  }

  return matrix[len1][len2];
}

/**
 * Parse LinkedIn URL to extract company information
 */
export function parseLinkedInUrlForCompany(
  url: string | undefined
): { type: 'company' | 'profile'; slug: string } | null {
  if (!url) {
    return null;
  }

  try {
    const urlObj = new URL(url);
    const path = urlObj.pathname;

    // Match company page pattern: /company/google
    const companyMatch = path.match(/\/company\/([^/?#]+)/);
    if (companyMatch) {
      return {
        type: 'company',
        slug: companyMatch[1],
      };
    }

    // Match profile pattern: /in/john-doe
    const profileMatch = path.match(/\/in\/([^/?#]+)/);
    if (profileMatch) {
      return {
        type: 'profile',
        slug: profileMatch[1],
      };
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Select the best company extraction from multiple sources
 * Prioritizes by confidence score
 */
export function selectBestCompanyExtraction(
  extractions: Array<{
    name: string;
    source: 'linkedin' | 'email' | 'job_title' | 'bio';
    confidence: number;
  }>
): { name: string; source: string; confidence: number } | null {
  if (extractions.length === 0) {
    return null;
  }

  // Sort by confidence (highest first)
  const sorted = [...extractions].sort((a, b) => b.confidence - a.confidence);

  return sorted[0];
}
