// SPDX-License-Identifier: EUPL-1.2
/**
 * HTML Parser Service for PersonalFlow CRM
 * Provides HTML parsing and content extraction using Cheerio
 * Supports LinkedIn profile parsing, company data extraction, and generic HTML processing
 */

import { BaseService } from '../BaseService';
import type { ServiceResult, DatabaseService } from '../../types/services';
import { safeExecute } from '../../utils/modernErrorHandling';
import * as cheerio from 'cheerio';

export interface HTMLParseOptions {
  url?: string;
  userAgent?: string;
  timeout?: number;
  removeScripts?: boolean;
  removeStyles?: boolean;
  preserveWhitespace?: boolean;
}

export interface ParsedHTML {
  title?: string;
  text: string;
  meta: Record<string, string>;
  links: Array<{ href: string; text: string }>;
  images: Array<{ src: string; alt: string }>;
  structuredData?: any;
  wordCount: number;
  language?: string;
}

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

export interface ExtractedContent {
  contacts?: Array<{
    name?: string;
    email?: string;
    phone?: string;
    title?: string;
    company?: string;
  }>;
  companies?: CompanyData[];
  emails?: string[];
  phones?: string[];
  urls?: string[];
  text: string;
  structured?: any;
}

export class HTMLParserService extends BaseService {
  private readonly DEFAULT_USER_AGENT =
    'PersonalFlow-CRM/1.0 (+https://personalflow.com)';
  private readonly MAX_CONTENT_LENGTH = 1000000; // 1MB limit
  private cache: Map<string, { data: ParsedHTML; timestamp: number }> =
    new Map();
  private readonly CACHE_TTL = 1000 * 60 * 30; // 30 minutes

  constructor(db?: DatabaseService) {
    super('HTMLParserService', db);
  }

  protected async initializeService(): Promise<void> {
    // Initialize any required parsers or configurations
    // For cheerio, no additional initialization needed
  }

  /**
   * Parse HTML content from string
   */
  async parseHTML(
    html: string,
    options: HTMLParseOptions = {}
  ): Promise<ServiceResult<ParsedHTML>> {
    return safeExecute(
      async () => {
        this.validateHTMLInput(html);

        const cached = this.checkCache(options.url || '');
        if (cached) return cached;

        const result = await this.parseHTMLInternal(html, options);
        this.updateCache(options.url || '', result);

        return result;
      },
      {
        service: this.serviceName,
        operation: 'parseHTML',
      }
    );
  }

  private validateHTMLInput(html: string): void {
    if (!html || typeof html !== 'string') {
      throw new Error('Invalid HTML content provided');
    }
    if (html.length > this.MAX_CONTENT_LENGTH) {
      throw new Error(
        `HTML content too large (${html.length} bytes, max: ${this.MAX_CONTENT_LENGTH})`
      );
    }
  }

  private checkCache(cacheKey: string): ParsedHTML | null {
    if (!cacheKey || !this.cache.has(cacheKey)) return null;
    const cached = this.cache.get(cacheKey)!;
    if (Date.now() - cached.timestamp < this.CACHE_TTL) {
      return cached.data;
    }
    this.cache.delete(cacheKey);
    return null;
  }

  private updateCache(cacheKey: string, result: ParsedHTML): void {
    if (cacheKey) {
      this.cache.set(cacheKey, { data: result, timestamp: Date.now() });
    }
  }

  private async parseHTMLInternal(
    html: string,
    options: HTMLParseOptions
  ): Promise<ParsedHTML> {
    const {
      extractMetaTags,
      extractLinks,
      extractImages,
      extractStructuredData,
      extractTitle,
      detectLanguage,
    } = await import('./parsers/HTMLParsingHelpers');

    const $ = cheerio.load(html);

    if (options.removeScripts !== false) {
      $('script').remove();
    }
    if (options.removeStyles !== false) {
      $('style').remove();
    }

    const title = extractTitle($);
    const meta = extractMetaTags($);
    const links = extractLinks($);
    const images = extractImages($);
    const structuredData = extractStructuredData($);
    const textContent = this.extractTextContent($, options);
    const language =
      $('html').attr('lang') || meta['language'] || detectLanguage(textContent);
    const wordCount = textContent
      .split(/\s+/)
      .filter((word) => word.length > 0).length;

    return {
      title,
      text: textContent,
      meta,
      links,
      images,
      structuredData,
      wordCount,
      language,
    };
  }

  /**
   * Extract LinkedIn profile data from HTML
   */
  async parseLinkedInProfile(
    html: string
  ): Promise<ServiceResult<LinkedInProfileData>> {
    return safeExecute(
      async () => {
        const {
          parseLinkedInBasicInfo,
          parseLinkedInExperience,
          parseLinkedInSkills,
        } = await import('./parsers/LinkedInParser');

        const $ = cheerio.load(html);
        const profile = parseLinkedInBasicInfo($);
        const experience = parseLinkedInExperience($);
        const skills = parseLinkedInSkills($);

        if (experience.length > 0) {
          profile.experience = experience;
        }
        if (skills.length > 0) {
          profile.skills = skills;
        }

        return profile as LinkedInProfileData;
      },
      {
        service: this.serviceName,
        operation: 'parseLinkedInProfile',
      }
    );
  }

  /**
   * Extract company data from HTML
   */
  async parseCompanyData(html: string): Promise<ServiceResult<CompanyData>> {
    return safeExecute(
      async () => {
        const {
          parseCompanyBasicInfo,
          parseCompanySpecialties,
          parseCompanySocialLinks,
        } = await import('./parsers/CompanyParser');

        const $ = cheerio.load(html);
        const company = parseCompanyBasicInfo($, html);
        const specialties = parseCompanySpecialties($);
        const socialLinks = parseCompanySocialLinks($);

        if (specialties.length > 0) {
          company.specialties = specialties;
        }
        if (Object.keys(socialLinks).length > 0) {
          company.socialLinks = socialLinks;
        }

        return company;
      },
      {
        service: this.serviceName,
        operation: 'parseCompanyData',
      }
    );
  }

  /**
   * Extract various types of content from HTML
   */
  async extractContent(html: string): Promise<ServiceResult<ExtractedContent>> {
    return safeExecute(
      async () => {
        const { extractEmails, extractPhoneNumbers, extractURLs } =
          await import('./parsers/ContentExtractor');
        const { extractStructuredData } = await import(
          './parsers/HTMLParsingHelpers'
        );

        const $ = cheerio.load(html);
        const textContent = $.text();

        const content: ExtractedContent = {
          contacts: [],
          companies: [],
          emails: extractEmails(textContent),
          phones: extractPhoneNumbers(textContent),
          urls: extractURLs($),
          text: this.extractTextContent($),
          structured: extractStructuredData($),
        };

        return content;
      },
      {
        service: this.serviceName,
        operation: 'extractContent',
      }
    );
  }

  /**
   * Clean HTML content for LLM processing
   */
  async cleanForLLM(html: string): Promise<ServiceResult<string>> {
    return safeExecute(
      async () => {
        const $ = cheerio.load(html);

        // Remove unwanted elements
        $(
          'script, style, nav, header, footer, aside, .sidebar, .menu, .navigation, .ads, .advertisement'
        ).remove();
        $('.cookie-notice, .popup, .modal, .overlay').remove();
        $('[style*="display:none"], [style*="visibility:hidden"]').remove();

        // Extract main content areas
        const contentSelectors = [
          'main',
          'article',
          '.content',
          '.main-content',
          '.post-content',
          '.entry-content',
          '#content',
          '#main',
        ];

        let mainContent = '';
        for (const selector of contentSelectors) {
          const $content = $(selector);
          if ($content.length > 0) {
            mainContent = $content.text();
            break;
          }
        }

        // If no main content found, use body text
        if (!mainContent) {
          mainContent = $('body').text();
        }

        // Clean up whitespace and normalize
        mainContent = mainContent
          .replace(/\s+/g, ' ')
          .replace(/\n{3,}/g, '\n\n')
          .trim();

        // Truncate if too long
        const maxLength = 50000; // 50k characters for LLM processing
        if (mainContent.length > maxLength) {
          mainContent = mainContent.substring(0, maxLength) + '...';
        }

        return mainContent;
      },
      {
        service: this.serviceName,
        operation: 'cleanForLLM',
      }
    );
  }

  /**
   * Clear cache
   */
  clearCache(): void {
    this.cache.clear();
  }

  /**
   * Get cache stats
   */
  getCacheStats(): { size: number; entries: number } {
    return {
      size: this.cache.size,
      entries: this.cache.size,
    };
  }

  /**
   * Extract text content from cheerio object
   */
  private extractTextContent(
    $: cheerio.CheerioAPI,
    options: HTMLParseOptions = {}
  ): string {
    // Remove unwanted elements
    $('script, style, noscript').remove();

    if (!options.preserveWhitespace) {
      // Get text and normalize whitespace
      return $.text()
        .replace(/\s+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    } else {
      return $.text().trim();
    }
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}
