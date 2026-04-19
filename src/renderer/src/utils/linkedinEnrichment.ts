// SPDX-License-Identifier: EUPL-1.2
import { logger } from './logger';
import {
  UnifiedContactFormData,
  EnrichmentData,
} from '../types/UnifiedContactModal';

export interface LinkedInProfile {
  fullName?: string;
  firstName?: string;
  lastName?: string;
  headline?: string;
  company?: string;
  jobTitle?: string;
  location?: string;
  profilePhotoUrl?: string;
  experience?: LinkedInExperience[];
  education?: LinkedInEducation[];
  skills?: string[];
  connections?: number;
}

export interface LinkedInExperience {
  company: string;
  title: string;
  startDate?: string;
  endDate?: string;
  current?: boolean;
  description?: string;
}

export interface LinkedInEducation {
  school: string;
  degree?: string;
  fieldOfStudy?: string;
  startYear?: number;
  endYear?: number;
}

export interface LinkedInEnrichmentResult {
  success: boolean;
  profile?: LinkedInProfile;
  error?: string;
  confidence: number;
}

/**
 * Utility functions for LinkedIn profile enrichment
 */

/**
 * Validate LinkedIn URL format
 */
export function validateLinkedInUrl(url: string): {
  isValid: boolean;
  error?: string;
  cleanUrl?: string;
} {
  if (!url.trim()) {
    return { isValid: true }; // Empty URL is valid (optional field)
  }

  const trimmed = url.trim();

  // Allow various LinkedIn URL formats
  const linkedinPatterns = [
    /^https?:\/\/(www\.)?linkedin\.com\/in\/[\w-]+\/?$/,
    /^https?:\/\/(www\.)?linkedin\.com\/pub\/[\w-]+\/[\w/]+\/?$/,
    /^linkedin\.com\/in\/[\w-]+\/?$/,
    /^www\.linkedin\.com\/in\/[\w-]+\/?$/,
    /^\/in\/[\w-]+\/?$/,
    /^[\w-]+$/, // Just the username
  ];

  let cleanUrl = trimmed;

  // Handle different URL formats
  if (linkedinPatterns.some((pattern) => pattern.test(trimmed))) {
    // If it's just a username, construct full URL
    if (/^[\w-]+$/.test(trimmed)) {
      cleanUrl = `https://www.linkedin.com/in/${trimmed}`;
    }
    // If it starts with /in/, add domain
    else if (trimmed.startsWith('/in/')) {
      cleanUrl = `https://www.linkedin.com${trimmed}`;
    }
    // If it doesn't have protocol, add it
    else if (
      trimmed.startsWith('linkedin.com') ||
      trimmed.startsWith('www.linkedin.com')
    ) {
      cleanUrl = `https://${trimmed}`;
    }

    // Ensure URL ends without trailing slash unless it's the base path
    if (cleanUrl.endsWith('/') && !cleanUrl.endsWith('/in/')) {
      cleanUrl = cleanUrl.slice(0, -1);
    }

    return { isValid: true, cleanUrl };
  }

  return {
    isValid: false,
    error:
      'Please enter a valid LinkedIn profile URL (e.g., linkedin.com/in/username)',
  };
}

/**
 * Extract LinkedIn username from URL
 */
export function extractLinkedInUsername(url: string): string | null {
  const validation = validateLinkedInUrl(url);
  if (!validation.isValid || !validation.cleanUrl) return null;

  const match = validation.cleanUrl.match(/linkedin\.com\/in\/([\w-]+)/);
  return match ? match[1] : null;
}

/**
 * Enrich contact data from LinkedIn profile
 */
export async function enrichFromLinkedIn(
  linkedinUrl: string
): Promise<LinkedInEnrichmentResult> {
  try {
    const validation = validateLinkedInUrl(linkedinUrl);
    if (!validation.isValid) {
      return {
        success: false,
        error: validation.error || 'Invalid LinkedIn URL',
        confidence: 0,
      };
    }

    if (!window.kg) {
      throw new Error('API not available');
    }

    const cleanUrl = validation.cleanUrl!;
    logger.info('Enriching contact from LinkedIn', { url: cleanUrl });

    // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
    const result = await window.kg.invoke('linkedin:enrichProfile', cleanUrl);

    if (result.success) {
      logger.info('LinkedIn enrichment successful', {
        url: cleanUrl,
        profileData: result.profile,
        confidence: result.confidence,
      });
    } else {
      logger.warn('LinkedIn enrichment failed', {
        url: cleanUrl,
        error: result.error,
      });
    }

    return result;
  } catch (error) {
    logger.error('LinkedIn enrichment error', {
      error: error instanceof Error ? error.message : 'Unknown error',
      url: linkedinUrl,
    });

    return {
      success: false,
      error: 'Failed to fetch LinkedIn profile data',
      confidence: 0,
    };
  }
}

/**
 * Convert LinkedIn profile to enrichment data
 */
export function linkedInProfileToEnrichmentData(
  profile: LinkedInProfile
): EnrichmentData {
  const fields: Partial<UnifiedContactFormData> = {};

  // Basic information
  if (profile.firstName) fields.firstName = profile.firstName;
  if (profile.lastName) fields.lastName = profile.lastName;

  // Professional information
  if (profile.company) fields.company = profile.company;
  if (profile.jobTitle) fields.jobTitle = profile.jobTitle;

  // Generate display name if not already set
  if (profile.fullName && !fields.displayName) {
    fields.displayName = profile.fullName;
  } else if (profile.firstName && profile.lastName && !fields.displayName) {
    fields.displayName = `${profile.firstName} ${profile.lastName}`;
  }

  return {
    source: 'linkedin',
    fields,
    confidence: 85, // LinkedIn data is generally high quality
    metadata: {
      headline: profile.headline,
      location: profile.location,
      profilePhotoUrl: profile.profilePhotoUrl,
      connections: profile.connections,
      experience: profile.experience,
      education: profile.education,
      skills: profile.skills,
    },
    originalData: profile,
  };
}

/**
 * Get LinkedIn enrichment suggestions for contact fields
 */

export function getLinkedInFieldSuggestions(
  profile: LinkedInProfile,
  currentFormData: UnifiedContactFormData
): Array<{
  field: string;
  currentValue: string | undefined;
  suggestedValue: string;
  confidence: number;
}> {
  const suggestions: Array<{
    field: string;
    currentValue: string | undefined;
    suggestedValue: string;
    confidence: number;
  }> = [];

  // First name suggestion
  if (
    profile.firstName &&
    (!currentFormData.firstName ||
      currentFormData.firstName !== profile.firstName)
  ) {
    suggestions.push({
      field: 'firstName',
      currentValue: currentFormData.firstName,
      suggestedValue: profile.firstName,
      confidence: 90,
    });
  }

  // Last name suggestion
  if (
    profile.lastName &&
    (!currentFormData.lastName || currentFormData.lastName !== profile.lastName)
  ) {
    suggestions.push({
      field: 'lastName',
      currentValue: currentFormData.lastName,
      suggestedValue: profile.lastName,
      confidence: 90,
    });
  }

  // Company suggestion
  if (
    profile.company &&
    (!currentFormData.company || currentFormData.company !== profile.company)
  ) {
    suggestions.push({
      field: 'company',
      currentValue: currentFormData.company,
      suggestedValue: profile.company,
      confidence: 85,
    });
  }

  // Job title suggestion
  if (
    profile.jobTitle &&
    (!currentFormData.jobTitle || currentFormData.jobTitle !== profile.jobTitle)
  ) {
    suggestions.push({
      field: 'jobTitle',
      currentValue: currentFormData.jobTitle,
      suggestedValue: profile.jobTitle,
      confidence: 85,
    });
  }

  return suggestions;
}

/**
 * Check if LinkedIn URL has changed and needs re-enrichment
 */
export function shouldRefreshLinkedInData(
  currentUrl: string,
  lastEnrichedUrl?: string,
  lastEnrichedTime?: Date,
  refreshThresholdHours: number = 24
): boolean {
  // If URL changed, always refresh
  if (currentUrl !== lastEnrichedUrl) return true;

  // If no last enriched time, refresh
  if (!lastEnrichedTime) return true;

  // If last enrichment was more than threshold hours ago, refresh
  const hoursSinceLastEnrichment =
    (Date.now() - lastEnrichedTime.getTime()) / (1000 * 60 * 60);
  return hoursSinceLastEnrichment > refreshThresholdHours;
}

/**
 * Generate notes from LinkedIn profile data
 */
export function generateLinkedInNotes(profile: LinkedInProfile): string {
  const notes: string[] = [];

  if (profile.headline) {
    notes.push(`LinkedIn: ${profile.headline}`);
  }

  if (profile.location) {
    notes.push(`Location: ${profile.location}`);
  }

  if (profile.connections) {
    notes.push(`${profile.connections.toLocaleString()} LinkedIn connections`);
  }

  if (profile.experience && profile.experience.length > 0) {
    const currentRole = profile.experience.find((exp) => exp.current);
    if (currentRole && currentRole.description) {
      notes.push(`Current role: ${currentRole.description}`);
    }
  }

  if (profile.skills && profile.skills.length > 0) {
    const topSkills = profile.skills.slice(0, 5).join(', ');
    notes.push(`Skills: ${topSkills}`);
  }

  return notes.join('\n');
}
