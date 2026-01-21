/**
 * Integration test suite for upgraded IntelligenceService
 * Tests HTML parsing integration and LLM-based entity extraction
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IntelligenceService } from '../IntelligenceService';
import { HTMLParserService } from '../HTMLParserService';
import { StructuredOutputValidator } from '../StructuredOutputValidator';
import { TransformersService } from '../TransformersService';

// Mock dependencies
const mockEntityService = {
  getEntity: vi.fn(),
  getEntitiesByType: vi.fn(),
};

const mockRelationshipService = {
  createRelation: vi.fn(),
  getRelations: vi.fn(),
};

const mockSearchService = {
  search: vi.fn(),
  findByEmail: vi.fn(),
  findDuplicates: vi.fn(),
  getEntityNetwork: vi.fn(),
};

const mockTransformersService = {
  extractEntitiesWithLLM: vi.fn(),
  generateEmbedding: vi.fn(),
  analyzeForDuplication: vi.fn(),
} as any;

describe('IntelligenceService - Integration Tests', () => {
  let intelligenceService: IntelligenceService;
  let htmlParserService: HTMLParserService;
  let validatorService: StructuredOutputValidator;

  beforeEach(async () => {
    // Initialize real services
    htmlParserService = new HTMLParserService();
    await htmlParserService.initialize();

    validatorService = new StructuredOutputValidator();
    await validatorService.initialize();

    // Create intelligence service with all dependencies
    intelligenceService = new IntelligenceService(
      null as any, // db
      mockEntityService,
      mockRelationshipService,
      mockSearchService,
      mockTransformersService,
      htmlParserService,
      validatorService
    );

    await intelligenceService.initialize();

    // Reset mocks
    vi.clearAllMocks();
  });

  describe('extractEntities with HTML parsing', () => {
    it('should extract entities from HTML with LLM processing', async () => {
      const html = `
        <html>
          <head><title>Contact Page</title></head>
          <body>
            <h1>John Doe - Software Engineer</h1>
            <p>Contact: john.doe@example.com | Phone: (555) 123-4567</p>
            <p>Currently working at Acme Corporation as a Senior Software Engineer.</p>
            <p>Specializes in React, Node.js, and cloud architecture.</p>
          </body>
        </html>
      `;

      // Mock LLM response
      mockTransformersService.extractEntitiesWithLLM.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'John Doe',
            properties: {
              first_name: 'John',
              last_name: 'Doe',
              email: 'john.doe@example.com',
              title: 'Senior Software Engineer',
              company: 'Acme Corporation',
            },
            confidence: 0.9,
          },
          {
            type: 'Company',
            name: 'Acme Corporation',
            properties: {
              company_name: 'Acme Corporation',
            },
            confidence: 0.8,
          },
          {
            type: 'Email',
            name: 'john.doe@example.com',
            properties: {
              address: 'john.doe@example.com',
            },
            confidence: 0.95,
          },
        ],
      });

      const result = await intelligenceService.extractEntities({
        text: 'Contact information',
        html,
        parse_html: true,
        use_llm: true,
        entity_types: ['Contact', 'Company', 'Email'],
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        expect(result.data.length).toBeGreaterThan(0);

        // Should have extracted and validated entities
        const contact = result.data.find((e) => e.type === 'Contact');
        expect(contact).toBeDefined();
        expect(contact?.name).toBe('John Doe');
        expect(contact?.properties.email).toBe('john.doe@example.com');

        // Should also have regex-extracted entities as fallback
        const emails = result.data.filter((e) => e.type === 'Email');
        expect(emails.length).toBeGreaterThan(0);
      }

      // Verify LLM was called with cleaned HTML content
      expect(
        mockTransformersService.extractEntitiesWithLLM
      ).toHaveBeenCalledWith(expect.stringContaining('John Doe'), [
        'Contact',
        'Company',
        'Email',
      ]);
    });

    it('should extract LinkedIn profile data and convert to contact', async () => {
      const linkedInHTML = `
        <html>
          <body>
            <h1 class="text-heading-xlarge">Jane Smith</h1>
            <div class="text-body-medium break-words">Product Manager at Tech Corp</div>
            <div class="text-body-small inline t-black--light break-words">New York, NY</div>
            <div class="core-section-container__content">
              <div class="break-words">Experienced product manager with 8+ years in tech.</div>
            </div>
            <div class="experience-section">
              <div class="experience-item">
                <div class="experience-item__title">Senior Product Manager</div>
                <div class="experience-item__subtitle">Tech Corp</div>
                <div class="experience-item__duration">2020-Present</div>
              </div>
            </div>
          </body>
        </html>
      `;

      const result = await intelligenceService.extractEntities({
        text: '',
        html: linkedInHTML,
        url: 'https://linkedin.com/in/janesmith',
        parse_html: true,
        use_llm: false, // Test HTML parsing without LLM
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        const contact = result.data.find((e) => e.type === 'Contact');
        expect(contact).toBeDefined();
        expect(contact?.name).toBe('Jane Smith');
        expect(contact?.properties.title).toBe('Product Manager at Tech Corp');
        expect(contact?.properties.location).toBe('New York, NY');
        expect(contact?.properties.linkedin_url).toBe(
          'https://linkedin.com/in/janesmith'
        );
        expect(contact?.confidence).toBe(0.9);
      }
    });

    it('should extract company data from company page HTML', async () => {
      const companyHTML = `
        <html>
          <head>
            <title>TechStart Inc. - Innovative Solutions</title>
            <meta name="description" content="Leading provider of AI-powered business solutions." />
          </head>
          <body>
            <h1>TechStart Inc.</h1>
            <div class="about-us">
              <p>Founded in 2018, TechStart Inc. is a technology company specializing in AI solutions.</p>
              <p>Headquarters: Seattle, WA</p>
              <p>Team size: 250+ employees</p>
            </div>
            <div class="industry">Artificial Intelligence</div>
            <div class="contact">
              <a href="mailto:info@techstart.com">info@techstart.com</a>
              <a href="https://techstart.com">techstart.com</a>
            </div>
          </body>
        </html>
      `;

      const result = await intelligenceService.extractEntities({
        text: '',
        html: companyHTML,
        parse_html: true,
        use_llm: false,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        const company = result.data.find((e) => e.type === 'Company');
        expect(company).toBeDefined();
        expect(company?.name).toBe('TechStart Inc.');
        expect(company?.properties.company_name).toBe('TechStart Inc.');
        expect(company?.confidence).toBe(0.85);

        // Should also extract emails from the page
        const emails = result.data.filter((e) => e.type === 'Email');
        expect(emails.length).toBeGreaterThan(0);
        expect(emails.some((e) => e.name === 'info@techstart.com')).toBe(true);
      }
    });

    it('should validate LLM extracted entities', async () => {
      const html = '<p>John Doe works at Google. Email: john@google.com</p>';

      // Mock LLM with invalid data to test validation
      mockTransformersService.extractEntitiesWithLLM.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'John Doe',
            properties: {
              first_name: 'John',
              last_name: 'Doe',
              email: 'john@google.com',
            },
            confidence: 0.9,
          },
          {
            type: 'Email',
            name: 'invalid-email', // This should fail validation
            properties: {
              address: 'invalid-email',
            },
            confidence: 0.8,
          },
        ],
      });

      const result = await intelligenceService.extractEntities({
        text: '',
        html,
        parse_html: true,
        use_llm: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        // Valid contact should be included
        const contact = result.data.find((e) => e.type === 'Contact');
        expect(contact).toBeDefined();

        // Invalid email should be filtered out by validation
        const invalidEmails = result.data.filter(
          (e) => e.type === 'Email' && e.properties.address === 'invalid-email'
        );
        expect(invalidEmails).toHaveLength(0);

        // But valid emails from regex should still be there
        const validEmails = result.data.filter(
          (e) =>
            e.type === 'Email' && e.properties.address === 'john@google.com'
        );
        expect(validEmails.length).toBeGreaterThan(0);
      }
    });

    it('should fall back to regex extraction when LLM fails', async () => {
      const html = '<p>Contact: jane@example.com, Phone: (555) 987-6543</p>';

      // Mock LLM failure
      mockTransformersService.extractEntitiesWithLLM.mockResolvedValue({
        success: false,
        error: 'Model not available',
      });

      const result = await intelligenceService.extractEntities({
        text: '',
        html,
        parse_html: true,
        use_llm: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        // Should still extract emails and phones using regex
        const emails = result.data.filter((e) => e.type === 'Email');
        const phones = result.data.filter((e) => e.type === 'Phone');

        expect(emails.length).toBeGreaterThan(0);
        expect(phones.length).toBeGreaterThan(0);
        expect(emails[0].name).toBe('jane@example.com');
      }
    });

    it('should handle HTML parsing errors gracefully', async () => {
      const result = await intelligenceService.extractEntities({
        text: 'Some plain text',
        html: null as any, // Invalid HTML
        parse_html: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      // Should still process the plain text
    });

    it('should combine text and HTML content properly', async () => {
      const text = 'Additional context: This person is a team lead.';
      const html = '<p>John Smith - Software Engineer at StartupX</p>';

      mockTransformersService.extractEntitiesWithLLM.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'John Smith',
            properties: {
              first_name: 'John',
              last_name: 'Smith',
              title: 'Team Lead Software Engineer',
              company: 'StartupX',
            },
            confidence: 0.85,
          },
        ],
      });

      const result = await intelligenceService.extractEntities({
        text,
        html,
        parse_html: true,
        use_llm: true,
      });

      expect(result.success).toBe(true);

      // Verify LLM was called with combined content
      expect(
        mockTransformersService.extractEntitiesWithLLM
      ).toHaveBeenCalledWith(
        expect.stringContaining('Additional context'),
        expect.any(Array)
      );
    });
  });

  describe('confidence threshold filtering', () => {
    it('should filter entities below confidence threshold', async () => {
      const html = '<p>Some content for entity extraction</p>';

      mockTransformersService.extractEntitiesWithLLM.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'High Confidence',
            properties: { first_name: 'High' },
            confidence: 0.9,
          },
          {
            type: 'Contact',
            name: 'Low Confidence',
            properties: { first_name: 'Low' },
            confidence: 0.5,
          },
        ],
      });

      const result = await intelligenceService.extractEntities({
        text: '',
        html,
        confidence_threshold: 0.8,
        use_llm: true,
      });

      expect(result.success).toBe(true);

      if (result.data) {
        const highConfidenceEntity = result.data.find(
          (e) => e.name === 'High Confidence'
        );
        const lowConfidenceEntity = result.data.find(
          (e) => e.name === 'Low Confidence'
        );

        expect(highConfidenceEntity).toBeDefined();
        expect(lowConfidenceEntity).toBeUndefined();
      }
    });
  });

  describe('error handling and edge cases', () => {
    it('should handle empty HTML content', async () => {
      const result = await intelligenceService.extractEntities({
        text: '',
        html: '',
        parse_html: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should handle very short text input', async () => {
      const result = await intelligenceService.extractEntities({
        text: 'Hi',
        use_llm: true,
      });

      expect(result.success).toBe(true);
      // Should not call LLM for very short text
      expect(
        mockTransformersService.extractEntitiesWithLLM
      ).not.toHaveBeenCalled();
    });

    it('should handle validator service not available', async () => {
      // Create service without validator
      const serviceWithoutValidator = new IntelligenceService(
        null as any,
        mockEntityService,
        mockRelationshipService,
        mockSearchService,
        mockTransformersService,
        htmlParserService,
        undefined // No validator
      );

      await serviceWithoutValidator.initialize();

      mockTransformersService.extractEntitiesWithLLM.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'Test User',
            properties: { first_name: 'Test' },
            confidence: 0.8,
          },
        ],
      });

      const result = await serviceWithoutValidator.extractEntities({
        text: 'Test User is a developer',
        use_llm: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThan(0);
    });
  });
});
