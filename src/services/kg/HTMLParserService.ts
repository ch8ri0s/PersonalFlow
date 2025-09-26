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
        // Validate input
        if (!html || typeof html !== 'string') {
          throw new Error('Invalid HTML content provided');
        }

        if (html.length > this.MAX_CONTENT_LENGTH) {
          throw new Error(
            `HTML content too large (${html.length} bytes, max: ${this.MAX_CONTENT_LENGTH})`
          );
        }

        // Check cache if URL provided
        const cacheKey = options.url || '';
        if (cacheKey && this.cache.has(cacheKey)) {
          const cached = this.cache.get(cacheKey)!;
          if (Date.now() - cached.timestamp < this.CACHE_TTL) {
            return cached.data;
          }
          this.cache.delete(cacheKey);
        }

        // Load HTML with cheerio
        const $ = cheerio.load(html);

        // Remove scripts and styles if requested
        if (options.removeScripts !== false) {
          $('script').remove();
        }
        if (options.removeStyles !== false) {
          $('style').remove();
        }

        // Extract basic information
        const title =
          $('title').first().text().trim() ||
          $('meta[property="og:title"]').attr('content') ||
          $('h1').first().text().trim();

        // Extract meta tags
        const meta: Record<string, string> = {};
        $('meta').each((_, element) => {
          const $meta = $(element);
          const name =
            $meta.attr('name') ||
            $meta.attr('property') ||
            $meta.attr('http-equiv');
          const content = $meta.attr('content');
          if (name && content) {
            meta[name] = content;
          }
        });

        // Extract links
        const links: Array<{ href: string; text: string }> = [];
        $('a[href]').each((_, element) => {
          const $link = $(element);
          const href = $link.attr('href');
          const text = $link.text().trim();
          if (href && text) {
            links.push({ href, text });
          }
        });

        // Extract images
        const images: Array<{ src: string; alt: string }> = [];
        $('img[src]').each((_, element) => {
          const $img = $(element);
          const src = $img.attr('src');
          const alt = $img.attr('alt') || '';
          if (src) {
            images.push({ src, alt });
          }
        });

        // Extract structured data (JSON-LD)
        let structuredData: any = null;
        $('script[type="application/ld+json"]').each((_, element) => {
          try {
            const jsonText = $(element).html();
            if (jsonText) {
              structuredData = JSON.parse(jsonText);
            }
          } catch (error) {
            // Ignore malformed JSON-LD
          }
        });

        // Extract main text content
        const textContent = this.extractTextContent($, options);

        // Detect language
        const language =
          $('html').attr('lang') ||
          meta['language'] ||
          this.detectLanguage(textContent);

        // Count words
        const wordCount = textContent
          .split(/\s+/)
          .filter((word) => word.length > 0).length;

        const result: ParsedHTML = {
          title,
          text: textContent,
          meta,
          links,
          images,
          structuredData,
          wordCount,
          language,
        };

        // Cache result if URL provided
        if (cacheKey) {
          this.cache.set(cacheKey, {
            data: result,
            timestamp: Date.now(),
          });
        }

        return result;
      },
      {
        service: this.serviceName,
        operation: 'parseHTML',
      }
    );
  }

  /**
   * Extract LinkedIn profile data from HTML
   */
  async parseLinkedInProfile(
    html: string
  ): Promise<ServiceResult<LinkedInProfileData>> {
    return safeExecute(
      async () => {
        const $ = cheerio.load(html);

        const profile: LinkedInProfileData = {};

        // Extract name
        profile.name =
          $('.text-heading-xlarge').first().text().trim() ||
          $('h1.top-card-layout__title').text().trim() ||
          $('[data-generated-suggestion-target]').first().text().trim();

        // Extract headline
        profile.headline =
          $('.text-body-medium.break-words').first().text().trim() ||
          $('.top-card-layout__headline').text().trim();

        // Extract location
        profile.location =
          $('.text-body-small.inline.t-black--light.break-words')
            .first()
            .text()
            .trim() || $('.top-card-layout__first-subline').text().trim();

        // Extract about section
        profile.about =
          $('.core-section-container__content .break-words')
            .first()
            .text()
            .trim() ||
          $('.summary-section .core-section-container__content').text().trim();

        // Extract profile URL if available
        const canonicalUrl = $('link[rel="canonical"]').attr('href');
        if (canonicalUrl && canonicalUrl.includes('linkedin.com')) {
          profile.profileUrl = canonicalUrl;
        }

        // Extract profile image
        const profileImg =
          $('.presence-entity__image').attr('src') ||
          $('.profile-photo-edit__preview').attr('src') ||
          $('img[data-delayed-url*="profile-displayphoto"]').attr(
            'data-delayed-url'
          );
        if (profileImg) {
          profile.imageUrl = profileImg;
        }

        // Extract experience (basic parsing)
        const experience: any[] = [];
        $(
          '.experience-section .core-section-container__content .experience-item'
        ).each((_, element) => {
          const $item = $(element);
          const title = $item.find('.experience-item__title').text().trim();
          const company = $item
            .find('.experience-item__subtitle')
            .text()
            .trim();
          const duration = $item
            .find('.experience-item__duration')
            .text()
            .trim();
          const description = $item
            .find('.experience-item__description')
            .text()
            .trim();

          if (title || company) {
            experience.push({ title, company, duration, description });
          }
        });
        if (experience.length > 0) {
          profile.experience = experience;
        }

        // Extract skills (basic parsing)
        const skills: string[] = [];
        $('.skills-section .skill-category-entity__name').each((_, element) => {
          const skill = $(element).text().trim();
          if (skill) {
            skills.push(skill);
          }
        });
        if (skills.length > 0) {
          profile.skills = skills;
        }

        return profile;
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
        const $ = cheerio.load(html);

        const company: CompanyData = {};

        // Extract company name from various sources
        company.name =
          $('h1').first().text().trim() ||
          $('meta[property="og:title"]').attr('content') ||
          $('title').text().split(/[-|–]/)[0].trim();

        // Extract description
        company.description =
          $('meta[name="description"]').attr('content') ||
          $('meta[property="og:description"]').attr('content') ||
          $('.company-description').first().text().trim();

        // Extract industry
        company.industry =
          $('.industry').text().trim() ||
          $('[data-industry]').attr('data-industry') ||
          $('.company-info .industry').text().trim();

        // Extract website
        company.website =
          $('.company-website a').attr('href') ||
          $('[data-website]').attr('data-website') ||
          $('link[rel="canonical"]').attr('href');

        // Extract location
        company.location =
          $('.company-location').text().trim() ||
          $('.location').text().trim() ||
          $('[data-location]').text().trim();

        // Extract company size
        company.size =
          $('.company-size').text().trim() || $('[data-size]').text().trim();

        // Extract founded year
        const foundedMatch = html.match(/founded[\s:]+(19|20)\d{2}/i);
        if (foundedMatch) {
          company.founded = foundedMatch[1] + foundedMatch[2];
        }

        // Extract specialties
        const specialties: string[] = [];
        $('.specialties li, .company-specialties li').each((_, element) => {
          const specialty = $(element).text().trim();
          if (specialty) {
            specialties.push(specialty);
          }
        });
        if (specialties.length > 0) {
          company.specialties = specialties;
        }

        // Extract logo
        company.logo =
          $('img.company-logo').attr('src') ||
          $('meta[property="og:image"]').attr('content') ||
          $('.logo img').attr('src');

        // Extract social links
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
        const $ = cheerio.load(html);

        const content: ExtractedContent = {
          contacts: [],
          companies: [],
          emails: [],
          phones: [],
          urls: [],
          text: '',
        };

        // Extract emails
        const emailRegex =
          /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
        const textContent = $.text();
        const emailMatches = textContent.match(emailRegex);
        if (emailMatches) {
          content.emails = [...new Set(emailMatches)]; // Remove duplicates
        }

        // Extract phone numbers
        const phoneRegex =
          /(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
        const phoneMatches = textContent.match(phoneRegex);
        if (phoneMatches) {
          content.phones = [...new Set(phoneMatches)];
        }

        // Extract URLs
        $('a[href]').each((_, element) => {
          const href = $(element).attr('href');
          if (href && (href.startsWith('http') || href.startsWith('https'))) {
            content.urls!.push(href);
          }
        });

        // Extract main text
        content.text = this.extractTextContent($);

        // Try to extract structured data
        $('script[type="application/ld+json"]').each((_, element) => {
          try {
            const jsonText = $(element).html();
            if (jsonText) {
              content.structured = JSON.parse(jsonText);
            }
          } catch (error) {
            // Ignore malformed JSON-LD
          }
        });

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

  /**
   * Basic language detection
   */
  private detectLanguage(text: string): string | undefined {
    // Very basic language detection based on common words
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
    const words = text.toLowerCase().split(/\s+/).slice(0, 100); // Check first 100 words

    const englishMatches = words.filter((word) =>
      englishWords.includes(word)
    ).length;
    const englishRatio = englishMatches / Math.min(words.length, 100);

    if (englishRatio > 0.1) {
      return 'en';
    }

    return undefined;
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}
