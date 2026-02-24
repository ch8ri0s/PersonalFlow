// SPDX-License-Identifier: EUPL-1.2
/**
 * Content extraction helpers
 */

import type * as cheerio from 'cheerio';

export function extractEmails(textContent: string): string[] {
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
  const emailMatches = textContent.match(emailRegex);
  return emailMatches ? [...new Set(emailMatches)] : [];
}

export function extractPhoneNumbers(textContent: string): string[] {
  const phoneRegex = /(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
  const phoneMatches = textContent.match(phoneRegex);
  return phoneMatches ? [...new Set(phoneMatches)] : [];
}

export function extractURLs($: cheerio.CheerioAPI): string[] {
  const urls: string[] = [];
  $('a[href]').each((_, element) => {
    const href = $(element).attr('href');
    if (href && (href.startsWith('http') || href.startsWith('https'))) {
      urls.push(href);
    }
  });
  return urls;
}
