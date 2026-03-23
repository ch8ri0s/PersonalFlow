// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityExtractionHelpers - Helper functions for entity extraction
 * Extracted from EntityExtractionService to reduce file size
 */

import type { ExtractedEntity } from '../../IntelligenceService.types';
import type { LinkedInProfileData, CompanyData } from '../../HTMLParserService';

/**
 * Convert LinkedIn profile data to Contact entity
 */
export function convertLinkedInToContact(
  profile: LinkedInProfileData,
  profileUrl: string
): ExtractedEntity | null {
  if (!profile.name) return null;

  const properties = buildContactProperties(profile, profileUrl);

  return {
    type: 'Contact',
    name: profile.name,
    properties,
    confidence: 0.9,
    source_text: `LinkedIn profile: ${profile.name}`,
  };
}

/**
 * Build contact properties from LinkedIn profile
 */
function buildContactProperties(
  profile: LinkedInProfileData,
  profileUrl: string
): Record<string, any> {
  const nameParts = (profile.name || '').split(' ');
  const properties: Record<string, any> = {
    full_name: profile.name,
    first_name: nameParts[0] || '',
    last_name: nameParts.slice(1).join(' ') || '',
  };

  // Add optional fields
  const optionalFields = {
    title: profile.headline,
    location: profile.location,
    bio: profile.about,
    linkedin_url: profileUrl,
    image_url: profile.imageUrl,
    tags: profile.skills,
  };
  Object.entries(optionalFields).forEach(([key, value]) => {
    if (value) properties[key] = value;
  });

  // Add experience info
  if (profile.experience?.[0]) {
    const job = profile.experience[0];
    if (job.company) properties.company = job.company;
    if (job.title) properties.job_title = job.title;
  }

  return properties;
}

/**
 * Convert company data to Company entity
 */
export function convertToCompanyEntity(
  company: CompanyData
): ExtractedEntity | null {
  if (!company.name) return null;

  const properties = buildCompanyProperties(company);

  return {
    type: 'Company',
    name: company.name,
    properties,
    confidence: 0.85,
    source_text: `Company data: ${company.name}`,
  };
}

/**
 * Build company properties from company data
 */
function buildCompanyProperties(company: CompanyData): Record<string, any> {
  const properties: Record<string, any> = {
    company_name: company.name,
  };

  // Add optional company fields
  const optionalFields = {
    description: company.description,
    industry: company.industry,
    website: company.website,
    location: company.location,
    size: company.size,
    founded: company.founded,
    logo_url: company.logo,
    specialties: company.specialties,
    linkedin_url: company.socialLinks?.linkedin,
    twitter_url: company.socialLinks?.twitter,
  };

  Object.entries(optionalFields).forEach(([key, value]) => {
    if (value) properties[key] = value;
  });

  return properties;
}

/**
 * Check if HTML content seems like a company page
 */
export function seemsLikeCompanyPage(html: string): boolean {
  const indicators = [
    'about us',
    'our company',
    'company overview',
    'founded in',
    'headquarters',
    'employees',
    'our mission',
    'leadership team',
    'careers',
    'contact us',
  ];
  const lower = html.toLowerCase();
  return indicators.filter((i) => lower.includes(i)).length >= 3;
}

/**
 * Check if a name is a valid person name
 */
export function isValidPersonName(name: string, skipWords: string[]): boolean {
  return !skipWords.some((word) => name.includes(word));
}
