// SPDX-License-Identifier: EUPL-1.2
/**
 * HTML parsing helper functions
 * Extracted to reduce complexity and improve maintainability
 */

import type * as cheerio from 'cheerio';

/**
 * Extract meta tags from HTML
 */
export function extractMetaTags($: cheerio.CheerioAPI): Record<string, string> {
  const meta: Record<string, string> = {};
  $('meta').each((_, element) => {
    const $meta = $(element);
    const name =
      $meta.attr('name') || $meta.attr('property') || $meta.attr('http-equiv');
    const content = $meta.attr('content');
    if (name && content) {
      meta[name] = content;
    }
  });
  return meta;
}

/**
 * Extract links from HTML
 */
export function extractLinks(
  $: cheerio.CheerioAPI
): Array<{ href: string; text: string }> {
  const links: Array<{ href: string; text: string }> = [];
  $('a[href]').each((_, element) => {
    const $link = $(element);
    const href = $link.attr('href');
    const text = $link.text().trim();
    if (href && text) {
      links.push({ href, text });
    }
  });
  return links;
}

/**
 * Extract images from HTML
 */
export function extractImages(
  $: cheerio.CheerioAPI
): Array<{ src: string; alt: string }> {
  const images: Array<{ src: string; alt: string }> = [];
  $('img[src]').each((_, element) => {
    const $img = $(element);
    const src = $img.attr('src');
    const alt = $img.attr('alt') || '';
    if (src) {
      images.push({ src, alt });
    }
  });
  return images;
}

/**
 * Extract structured JSON-LD data
 */
export function extractStructuredData($: cheerio.CheerioAPI): any | null {
  let structuredData: any = null;
  $('script[type="application/ld+json"]').each((_, element) => {
    try {
      const jsonText = $(element).html();
      if (jsonText) {
        structuredData = JSON.parse(jsonText);
      }
    } catch {
      // Ignore malformed JSON-LD
    }
  });
  return structuredData;
}

/**
 * Extract title from HTML
 */
export function extractTitle($: cheerio.CheerioAPI): string {
  return (
    $('title').first().text().trim() ||
    $('meta[property="og:title"]').attr('content') ||
    $('h1').first().text().trim()
  );
}

/**
 * Detect language from text
 */
export function detectLanguage(text: string): string | undefined {
  const englishWords = [
    'the',
    'and',
    'or',
    'but',
    'in',
    'on',
    'at',
    'to',
    'for',
    'of',
    'with',
    'by',
  ];
  const words = text.toLowerCase().split(/\s+/).slice(0, 100);
  const englishMatches = words.filter((word) =>
    englishWords.includes(word)
  ).length;
  const englishRatio = englishMatches / Math.min(words.length, 100);
  if (englishRatio > 0.1) {
    return 'en';
  }
  return undefined;
}
