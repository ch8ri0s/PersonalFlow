// SPDX-License-Identifier: EUPL-1.2
/**
 * Company data parsing helpers
 */

import type * as cheerio from 'cheerio';

export interface CompanyData {
  name?: string;
  description?: string;
  industry?: string;
  website?: string;
  location?: string;
  size?: string;
  founded?: string;
  specialties?: string[];
  logo?: string;
  socialLinks?: Record<string, string>;
}

export function parseCompanyBasicInfo(
  $: cheerio.CheerioAPI,
  html: string
): CompanyData {
  const company: CompanyData = {};

  company.name = extractCompanyName($);
  company.description = extractCompanyDescription($);
  company.industry = extractCompanyIndustry($);
  company.website = extractCompanyWebsite($);
  company.location = extractCompanyLocation($);
  company.size = extractCompanySize($);
  company.founded = extractCompanyFounded(html);
  company.logo = extractCompanyLogo($);

  return company;
}

function extractCompanyName($: cheerio.CheerioAPI): string {
  return (
    $('h1').first().text().trim() ||
    $('meta[property="og:title"]').attr('content') ||
    $('title').text().split(/[-|–]/)[0].trim()
  );
}

function extractCompanyDescription($: cheerio.CheerioAPI): string {
  return (
    $('meta[name="description"]').attr('content') ||
    $('meta[property="og:description"]').attr('content') ||
    $('.company-description').first().text().trim()
  );
}

function extractCompanyIndustry($: cheerio.CheerioAPI): string {
  return (
    $('.industry').text().trim() ||
    $('[data-industry]').attr('data-industry') ||
    $('.company-info .industry').text().trim()
  );
}

function extractCompanyWebsite($: cheerio.CheerioAPI): string {
  return (
    $('.company-website a').attr('href') ??
    $('[data-website]').attr('data-website') ??
    $('link[rel="canonical"]').attr('href') ??
    ''
  );
}

function extractCompanyLocation($: cheerio.CheerioAPI): string {
  return (
    $('.company-location').text().trim() ||
    $('.location').text().trim() ||
    $('[data-location]').text().trim()
  );
}

function extractCompanySize($: cheerio.CheerioAPI): string {
  return $('.company-size').text().trim() || $('[data-size]').text().trim();
}

function extractCompanyFounded(html: string): string | undefined {
  const foundedMatch = html.match(/founded[\s:]+(19|20)\d{2}/i);
  if (foundedMatch) {
    return foundedMatch[1] + foundedMatch[2];
  }
  return undefined;
}

function extractCompanyLogo($: cheerio.CheerioAPI): string {
  return (
    $('img.company-logo').attr('src') ??
    $('meta[property="og:image"]').attr('content') ??
    $('.logo img').attr('src') ??
    ''
  );
}

export function parseCompanySpecialties($: cheerio.CheerioAPI): string[] {
  const specialties: string[] = [];
  $('.specialties li, .company-specialties li').each((_, element) => {
    const specialty = $(element).text().trim();
    if (specialty) {
      specialties.push(specialty);
    }
  });
  return specialties;
}

export function parseCompanySocialLinks(
  $: cheerio.CheerioAPI
): Record<string, string> {
  const socialLinks: Record<string, string> = {};
  $(
    'a[href*="linkedin.com"], a[href*="twitter.com"], a[href*="facebook.com"]'
  ).each((_, element) => {
    const href = $(element).attr('href');
    if (href) {
      if (href.includes('linkedin.com')) socialLinks.linkedin = href;
      if (href.includes('twitter.com')) socialLinks.twitter = href;
      if (href.includes('facebook.com')) socialLinks.facebook = href;
    }
  });
  return socialLinks;
}
