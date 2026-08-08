// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedIn profile parsing helpers — Cheerio / HTML-STRING parser.
 *
 * ROLE (Story 57.3): This is the server-side, HTML-string parser for the
 * generic intelligence extraction path. It takes a `cheerio.CheerioAPI`
 * (a parsed HTML *string*), NOT a live browser DOM. It is deliberately
 * DISTINCT from the live-DOM capture surface
 * `src/shared/linkedin/profileExtractor.ts` — do NOT confuse the two, and
 * do NOT route live-DOM captures through here.
 *
 * Reachability (verified 2026-07-24): still LIVE via the generic
 * HTML-entity path — `EntityExtractionService.extractEntities` /
 * `extractEntitiesFromHTML` → `HTMLExtractionHelpers.extractStructuredHTMLEntities`
 * / `extractLinkedInFromHTML` → `HTMLParserService.parseLinkedInProfile`
 * (dynamic import) → here. The Story 57.3 reachability audit flagged the
 * dead `processLinkedInProfile` facade method (removed), but this parser
 * itself remains reachable through the kept generic methods, so AC2
 * resolves to KEEP-with-role-separation (documented here + covered by
 * `tests/unit/services/kg/parsers/LinkedInParser.test.ts`).
 */

import type * as cheerio from 'cheerio';

export interface LinkedInProfileData {
  name?: string;
  headline?: string;
  location?: string;
  about?: string;
  experience?: Array<{
    title: string;
    company: string;
    duration?: string;
    description?: string;
  }>;
  education?: Array<{
    school: string;
    degree?: string;
    field?: string;
    duration?: string;
  }>;
  skills?: string[];
  profileUrl?: string;
  imageUrl?: string;
}

export function parseLinkedInBasicInfo(
  $: cheerio.CheerioAPI
): Partial<LinkedInProfileData> {
  const profile: Partial<LinkedInProfileData> = {};

  profile.name = extractLinkedInName($);
  profile.headline = extractLinkedInHeadline($);
  profile.location = extractLinkedInLocation($);
  profile.about = extractLinkedInAbout($);
  profile.profileUrl = extractLinkedInUrl($);
  profile.imageUrl = extractLinkedInImage($);

  return profile;
}

function extractLinkedInName($: cheerio.CheerioAPI): string {
  return (
    $('.text-heading-xlarge').first().text().trim() ||
    $('h1.top-card-layout__title').text().trim() ||
    $('[data-generated-suggestion-target]').first().text().trim()
  );
}

function extractLinkedInHeadline($: cheerio.CheerioAPI): string | undefined {
  const headline =
    $('.text-body-medium.break-words').first().text().trim() ||
    $('.top-card-layout__headline').text().trim();
  return headline || undefined;
}

function extractLinkedInLocation($: cheerio.CheerioAPI): string {
  return (
    $('.text-body-small.inline.t-black--light.break-words')
      .first()
      .text()
      .trim() || $('.top-card-layout__first-subline').text().trim()
  );
}

function extractLinkedInAbout($: cheerio.CheerioAPI): string {
  return (
    $('.core-section-container__content .break-words').first().text().trim() ||
    $('.summary-section .core-section-container__content').text().trim()
  );
}

function extractLinkedInUrl($: cheerio.CheerioAPI): string | undefined {
  const canonicalUrl = $('link[rel="canonical"]').attr('href');
  if (canonicalUrl?.includes('linkedin.com')) {
    return canonicalUrl;
  }
  return undefined;
}

function extractLinkedInImage($: cheerio.CheerioAPI): string | undefined {
  return (
    $('.presence-entity__image').attr('src') ||
    $('.profile-photo-edit__preview').attr('src') ||
    $('img[data-delayed-url*="profile-displayphoto"]').attr('data-delayed-url')
  );
}

export function parseLinkedInExperience($: cheerio.CheerioAPI): any[] {
  const experience: any[] = [];
  $(
    '.experience-section .core-section-container__content .experience-item'
  ).each((_, element) => {
    const $item = $(element);
    const title = $item.find('.experience-item__title').text().trim();
    const company = $item.find('.experience-item__subtitle').text().trim();
    const duration = $item.find('.experience-item__duration').text().trim();
    const description = $item
      .find('.experience-item__description')
      .text()
      .trim();
    if (title || company) {
      experience.push({ title, company, duration, description });
    }
  });
  return experience;
}

export function parseLinkedInSkills($: cheerio.CheerioAPI): string[] {
  const skills: string[] = [];
  $('.skills-section .skill-category-entity__name').each((_, element) => {
    const skill = $(element).text().trim();
    if (skill) {
      skills.push(skill);
    }
  });
  return skills;
}
