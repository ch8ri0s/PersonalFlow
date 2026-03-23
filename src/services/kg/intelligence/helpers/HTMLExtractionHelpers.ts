// SPDX-License-Identifier: EUPL-1.2
/**
 * HTML Extraction Helper Functions
 *
 * Helper functions for extracting entities from HTML content.
 * Used by EntityExtractionService to keep the main service file smaller.
 */

import type {
  HTMLParserService,
  LinkedInProfileData,
  CompanyData,
} from '../../HTMLParserService';
import type { ExtractedEntity } from '../../IntelligenceService.types';
import {
  convertLinkedInToContact,
  convertToCompanyEntity,
  seemsLikeCompanyPage,
} from './EntityExtractionHelpers';

/**
 * Extract text content from HTML
 */
export async function extractTextFromHTML(
  htmlParserService: HTMLParserService | undefined,
  html: string,
  existingText?: string
): Promise<string> {
  if (!htmlParserService) return existingText || '';
  const parsedResult = await htmlParserService.cleanForLLM(html);
  if (!parsedResult.data) return existingText || '';
  return existingText
    ? `${existingText}\n\n${parsedResult.data}`
    : parsedResult.data;
}

/**
 * Extract structured entities from HTML (LinkedIn, Company pages)
 */
export async function extractStructuredHTMLEntities(
  htmlParserService: HTMLParserService | undefined,
  html: string,
  url: string | undefined,
  entities: ExtractedEntity[]
): Promise<void> {
  if (!htmlParserService) return;

  if (url?.includes('linkedin.com')) {
    const linkedInResult = await htmlParserService.parseLinkedInProfile(html);
    if (linkedInResult.data) {
      const contact = convertLinkedInToContact(linkedInResult.data, url);
      if (contact) entities.push(contact);
    }
  }

  if (seemsLikeCompanyPage(html)) {
    const companyResult = await htmlParserService.parseCompanyData(html);
    if (companyResult.data) {
      const company = convertToCompanyEntity(companyResult.data);
      if (company) entities.push(company);
    }
  }
}

/**
 * Parse HTML content and return parsed result
 */
export async function parseHTMLContent(
  htmlParserService: HTMLParserService | undefined,
  html: string
): Promise<any | null> {
  if (!htmlParserService) return null;

  const parseResult = await htmlParserService.parseHTML(html);
  return parseResult.success && parseResult.data ? parseResult.data : null;
}

/**
 * Extract LinkedIn profile from HTML
 */
export async function extractLinkedInFromHTML(
  htmlParserService: HTMLParserService | undefined,
  html: string,
  parsed: any,
  entities: any[]
): Promise<void> {
  const isLinkedIn =
    parsed.title?.includes('LinkedIn') || html.includes('linkedin.com');

  if (!isLinkedIn || !htmlParserService) return;

  const profileResult = await htmlParserService.parseLinkedInProfile(html);

  if (profileResult?.success && profileResult.data) {
    const contactEntity = convertLinkedInToContact(
      profileResult.data,
      profileResult.data.profileUrl || ''
    );
    if (contactEntity) entities.push(contactEntity);
  }
}

/**
 * Extract company data from HTML
 */
export async function extractCompanyFromHTML(
  htmlParserService: HTMLParserService | undefined,
  html: string,
  entities: any[]
): Promise<void> {
  if (!seemsLikeCompanyPage(html) || !htmlParserService) return;

  const companyResult = await htmlParserService.parseCompanyData(html);

  if (companyResult.success && companyResult.data) {
    const companyEntity = convertToCompanyEntity(companyResult.data);
    if (companyEntity) entities.push(companyEntity);
  }
}

/**
 * Parse LinkedIn profile from HTML
 */
export async function parseLinkedInProfile(
  htmlParserService: HTMLParserService,
  html: string
): Promise<LinkedInProfileData> {
  const profileResult = await htmlParserService.parseLinkedInProfile(html);
  if (!profileResult.success || !profileResult.data) {
    throw new Error('Failed to extract LinkedIn profile data');
  }
  return profileResult.data;
}

/**
 * Parse company website from HTML
 */
export async function parseCompanyWebsite(
  htmlParserService: HTMLParserService,
  html: string
): Promise<CompanyData> {
  const companyResult = await htmlParserService.parseCompanyData(html);
  if (!companyResult.success || !companyResult.data) {
    throw new Error('Failed to extract company data');
  }
  return companyResult.data;
}
