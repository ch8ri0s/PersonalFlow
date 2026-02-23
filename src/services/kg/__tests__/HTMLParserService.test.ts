// SPDX-License-Identifier: EUPL-1.2
/**
 * Test suite for HTMLParserService
 * Tests HTML parsing, content extraction, and LinkedIn/company data parsing
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { HTMLParserService } from '../HTMLParserService';

describe('HTMLParserService', () => {
  let htmlParserService: HTMLParserService;

  beforeEach(async () => {
    htmlParserService = new HTMLParserService();
    await htmlParserService.initialize();
  });

  describe('parseHTML', () => {
    it('should parse basic HTML content', async () => {
      const html = `
        <html>
          <head><title>Test Page</title></head>
          <body>
            <h1>Welcome</h1>
            <p>This is a test page.</p>
            <a href="https://example.com">Link</a>
            <img src="image.jpg" alt="Test Image" />
          </body>
        </html>
      `;

      const result = await htmlParserService.parseHTML(html);
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        expect(result.data.title).toBe('Test Page');
        expect(result.data.text).toContain('Welcome');
        expect(result.data.text).toContain('This is a test page.');
        expect(result.data.links).toHaveLength(1);
        expect(result.data.links[0].href).toBe('https://example.com');
        expect(result.data.images).toHaveLength(1);
        expect(result.data.images[0].src).toBe('image.jpg');
        expect(result.data.wordCount).toBeGreaterThan(0);
      }
    });

    it('should remove scripts and styles by default', async () => {
      const html = `
        <html>
          <head>
            <script>alert('test');</script>
            <style>body { color: red; }</style>
          </head>
          <body>
            <p>Clean content</p>
            <script>console.log('inline');</script>
          </body>
        </html>
      `;

      const result = await htmlParserService.parseHTML(html);
      expect(result.success).toBe(true);
      expect(result.data?.text).toContain('Clean content');
      expect(result.data?.text).not.toContain('alert');
      expect(result.data?.text).not.toContain('color: red');
    });

    it('should extract meta information', async () => {
      const html = `
        <html>
          <head>
            <meta name="description" content="Test description" />
            <meta property="og:title" content="Open Graph Title" />
            <meta name="keywords" content="test, html, parser" />
          </head>
          <body>Content</body>
        </html>
      `;

      const result = await htmlParserService.parseHTML(html);
      expect(result.success).toBe(true);
      expect(result.data?.meta).toBeDefined();
      expect(result.data?.meta.description).toBe('Test description');
      expect(result.data?.meta['og:title']).toBe('Open Graph Title');
      expect(result.data?.meta.keywords).toBe('test, html, parser');
    });

    it('should handle malformed HTML gracefully', async () => {
      const html = `
        <html>
          <head><title>Broken
          <body>
            <p>Unclosed paragraph
            <div><span>Nested content</div>
          </body>
      `;

      const result = await htmlParserService.parseHTML(html);
      expect(result.success).toBe(true);
      expect(result.data?.text).toContain('Nested content');
    });

    it('should reject empty or invalid input', async () => {
      const result = await htmlParserService.parseHTML('');
      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid HTML content');
    });
  });

  describe('parseLinkedInProfile', () => {
    it('should extract LinkedIn profile data', async () => {
      const html = `
        <html>
          <body>
            <h1 class="text-heading-xlarge">John Doe</h1>
            <div class="text-body-medium break-words">Senior Software Engineer</div>
            <div class="text-body-small inline t-black--light break-words">San Francisco, CA</div>
            <div class="core-section-container__content">
              <div class="break-words">Experienced software engineer with expertise in React and Node.js</div>
            </div>
          </body>
        </html>
      `;

      const result = await htmlParserService.parseLinkedInProfile(html);
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        expect(result.data.name).toBe('John Doe');
        expect(result.data.headline).toBe('Senior Software Engineer');
        expect(result.data.location).toBe('San Francisco, CA');
        expect(result.data.about).toContain('Experienced software engineer');
      }
    });

    it('should handle LinkedIn profile with minimal data', async () => {
      const html = `
        <html>
          <body>
            <h1 class="text-heading-xlarge">Jane Smith</h1>
          </body>
        </html>
      `;

      const result = await htmlParserService.parseLinkedInProfile(html);
      expect(result.success).toBe(true);
      expect(result.data?.name).toBe('Jane Smith');
      // Headline may be undefined or empty string when not found
      expect(result.data?.headline || undefined).toBeUndefined();
    });
  });

  describe('parseCompanyData', () => {
    it('should extract company information', async () => {
      const html = `
        <html>
          <head>
            <title>Acme Corporation - Technology Solutions</title>
            <meta name="description" content="Leading provider of innovative technology solutions." />
          </head>
          <body>
            <h1>Acme Corporation</h1>
            <div class="company-info">
              <div class="industry">Technology</div>
              <div class="location">New York, NY</div>
              <div class="company-size">1000+ employees</div>
            </div>
            <div class="company-description">
              We provide cutting-edge technology solutions for businesses worldwide.
            </div>
          </body>
        </html>
      `;

      const result = await htmlParserService.parseCompanyData(html);
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        expect(result.data.name).toBe('Acme Corporation');
        expect(result.data.description).toContain(
          'innovative technology solutions'
        );
        expect(result.data.industry).toBe('Technology');
        expect(result.data.location).toBe('New York, NY');
        expect(result.data.size).toBe('1000+ employees');
      }
    });
  });

  describe('extractContent', () => {
    it('should extract emails and phone numbers', async () => {
      const html = `
        <html>
          <body>
            <p>Contact us at info@example.com or call (555) 123-4567</p>
            <p>Sales: sales@example.com, Support: +1-800-555-0199</p>
            <a href="https://example.com">Visit our website</a>
          </body>
        </html>
      `;

      const result = await htmlParserService.extractContent(html);
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        expect(result.data.emails).toContain('info@example.com');
        expect(result.data.emails).toContain('sales@example.com');
        expect(result.data.phones?.length).toBeGreaterThan(0);
        expect(result.data.urls).toContain('https://example.com');
      }
    });
  });

  describe('cleanForLLM', () => {
    it('should clean HTML for LLM processing', async () => {
      const html = `
        <html>
          <head>
            <script>alert('test');</script>
            <style>body { color: red; }</style>
          </head>
          <body>
            <nav class="navigation">Navigation menu</nav>
            <header>Header content</header>
            <main>
              <article>
                <h1>Main Article</h1>
                <p>This is the main content that should be preserved.</p>
              </article>
            </main>
            <aside class="sidebar">Sidebar content</aside>
            <footer>Footer content</footer>
            <div class="ads">Advertisement</div>
          </body>
        </html>
      `;

      const result = await htmlParserService.cleanForLLM(html);
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        expect(result.data).toContain('Main Article');
        expect(result.data).toContain('main content that should be preserved');
        expect(result.data).not.toContain('alert');
        expect(result.data).not.toContain('Navigation menu');
        expect(result.data).not.toContain('Advertisement');
      }
    });

    it('should truncate very long content', async () => {
      const longContent = 'A'.repeat(60000);
      const html = `<html><body><p>${longContent}</p></body></html>`;

      const result = await htmlParserService.cleanForLLM(html);
      expect(result.success).toBe(true);
      expect(result.data?.length).toBeLessThanOrEqual(50003); // 50000 + '...'
    });
  });

  describe('cache functionality', () => {
    it('should cache parsed results', async () => {
      const html = '<html><body><p>Test content</p></body></html>';
      const url = 'https://example.com';

      // First call
      const result1 = await htmlParserService.parseHTML(html, { url });
      expect(result1.success).toBe(true);

      // Second call should use cache
      const result2 = await htmlParserService.parseHTML(html, { url });
      expect(result2.success).toBe(true);
      expect(result2.data?.text).toBe(result1.data?.text);

      // Verify cache stats
      const stats = htmlParserService.getCacheStats();
      expect(stats.size).toBe(1);
    });

    it('should clear cache', async () => {
      const html = '<html><body><p>Test content</p></body></html>';

      await htmlParserService.parseHTML(html, { url: 'https://example.com' });
      expect(htmlParserService.getCacheStats().size).toBe(1);

      htmlParserService.clearCache();
      expect(htmlParserService.getCacheStats().size).toBe(0);
    });
  });

  describe('error handling', () => {
    it('should handle oversized content', async () => {
      const oversizedHtml =
        '<html><body>' + 'A'.repeat(2000000) + '</body></html>';

      const result = await htmlParserService.parseHTML(oversizedHtml);
      expect(result.success).toBe(false);
      expect(result.error).toContain('too large');
    });

    it('should handle invalid HTML gracefully', async () => {
      const result = await htmlParserService.parseHTML(null as any);
      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid HTML content');
    });
  });
});
