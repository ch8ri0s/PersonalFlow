/**
 * Extraction Prompts Unit Tests
 *
 * Tests prompt templates for entity extraction using Gemma 3 1B IT model.
 * Includes structural tests and benchmark-style quality tests for prompt templates.
 */

import { describe, it, expect } from 'vitest';
import {
  ENTITY_EXTRACTION_PROMPT,
  EMAIL_SIGNATURE_PROMPT,
  LINKEDIN_BIO_PROMPT,
  buildExtractionPrompt,
  detectTextContext,
} from '../../../../../../src/services/kg/intelligence/extraction/prompts';

describe('Prompt Templates', () => {
  describe('ENTITY_EXTRACTION_PROMPT', () => {
    it('should contain input text placeholder', () => {
      expect(ENTITY_EXTRACTION_PROMPT).toContain('{input_text}');
    });

    it('should request JSON output format', () => {
      expect(ENTITY_EXTRACTION_PROMPT.toLowerCase()).toContain('json');
    });

    it('should mention Contact and Company entity types', () => {
      expect(ENTITY_EXTRACTION_PROMPT).toContain('Contact');
      expect(ENTITY_EXTRACTION_PROMPT).toContain('Company');
    });
  });
});

describe('buildExtractionPrompt', () => {
  it('should replace placeholder with input text', () => {
    const text = 'John Doe works at Acme Corp';
    const prompt = buildExtractionPrompt(text);

    expect(prompt).toContain(text);
    expect(prompt).not.toContain('{input_text}');
  });

  it('should use general template by default', () => {
    const prompt = buildExtractionPrompt('Some text');

    expect(prompt).toContain('Extract contact and company information');
  });

  it('should use email signature template when context is email_signature', () => {
    const prompt = buildExtractionPrompt(
      'Best regards, John',
      'email_signature'
    );

    expect(prompt).toContain('email signature');
  });

  it('should use LinkedIn template when context is linkedin_bio', () => {
    const prompt = buildExtractionPrompt(
      'VP of Product at Tech',
      'linkedin_bio'
    );

    expect(prompt).toContain('LinkedIn');
  });

  it('should truncate text exceeding 8000 characters', () => {
    const longText = 'A'.repeat(9000);
    const prompt = buildExtractionPrompt(longText);

    // Text should be truncated at 8000 chars (Gemma 3 1B IT limit).
    // Assert on the truncated-text marker ('A' * 8000 + '...') rather than
    // a bare '...' substring, which would false-positive if the prompt
    // template ever contained an ellipsis of its own.
    expect(prompt.length).toBeLessThan(longText.length);
    expect(prompt).toContain('A'.repeat(8000) + '...');
    expect(prompt).not.toContain('A'.repeat(8001));
  });

  it('should not truncate text under 8000 characters', () => {
    const mediumText = 'A'.repeat(5000);
    const prompt = buildExtractionPrompt(mediumText);

    expect(prompt).toContain(mediumText);
    expect(prompt).not.toContain('...');
  });

  it('should not truncate short text', () => {
    const shortText = 'John Doe';
    const prompt = buildExtractionPrompt(shortText);

    expect(prompt).toContain(shortText);
    expect(prompt).not.toContain('...');
  });

  it('should preserve text at exactly 8000 characters', () => {
    const exactText = 'B'.repeat(8000);
    const prompt = buildExtractionPrompt(exactText);

    expect(prompt).toContain(exactText);
    expect(prompt).not.toContain('...');
  });
});

describe('detectTextContext', () => {
  describe('Email Signature Detection', () => {
    it('should detect "Best regards" as email signature', () => {
      const text = 'Best regards,\nJohn Doe';
      expect(detectTextContext(text)).toBe('email_signature');
    });

    it('should detect "Sincerely" as email signature', () => {
      const text = 'Sincerely,\nJane Smith';
      expect(detectTextContext(text)).toBe('email_signature');
    });

    it('should detect phone number labels as email signature', () => {
      const text = 'John Doe\nTel: +1-555-1234';
      expect(detectTextContext(text)).toBe('email_signature');
    });

    it('should detect mobile labels as email signature', () => {
      const text = 'Contact\nMobile: 555-1234';
      expect(detectTextContext(text)).toBe('email_signature');
    });
  });

  describe('LinkedIn Bio Detection', () => {
    it('should detect LinkedIn keyword', () => {
      const text = 'View my LinkedIn profile';
      expect(detectTextContext(text)).toBe('linkedin_bio');
    });

    it('should detect "connections" as LinkedIn', () => {
      const text = '500+ connections';
      expect(detectTextContext(text)).toBe('linkedin_bio');
    });

    it('should detect pipe separator as LinkedIn headline', () => {
      const text = 'John Doe | Software Engineer | Tech Corp';
      expect(detectTextContext(text)).toBe('linkedin_bio');
    });

    it('should detect "building" language as LinkedIn', () => {
      const text = 'Building the future of AI';
      expect(detectTextContext(text)).toBe('linkedin_bio');
    });

    it('should detect "passionate about" as LinkedIn', () => {
      const text = 'Passionate about technology and innovation';
      expect(detectTextContext(text)).toBe('linkedin_bio');
    });
  });

  describe('General Context', () => {
    it('should return general for plain text', () => {
      const text = 'I met John Doe yesterday.';
      expect(detectTextContext(text)).toBe('general');
    });

    it('should return general for meeting notes', () => {
      const text = 'Meeting with the CEO of Acme Corp about Q4 planning.';
      expect(detectTextContext(text)).toBe('general');
    });

    it('should return general for email body without signature', () => {
      const text = 'Hi,\n\nPlease review the attached document.';
      expect(detectTextContext(text)).toBe('general');
    });
  });
});

/**
 * Benchmark-style tests for prompt template quality.
 * These test the prompt structure and content — not actual model inference.
 * They verify prompts contain the right instructions for Gemma 3 1B IT.
 */
describe('Prompt Quality Benchmarks', () => {
  describe('Entity Extraction Prompt (AC #3)', () => {
    it('should produce a well-formed prompt for email signature with contact + company', () => {
      const input =
        'Sarah Chen, VP Engineering at TechCorp, sarah@techcorp.com';
      const prompt = buildExtractionPrompt(input);

      // Prompt should contain the input text
      expect(prompt).toContain(input);
      // Prompt should instruct JSON output
      expect(prompt).toContain('JSON array');
      // Prompt should specify entity types
      expect(prompt).toContain('"Contact"');
      expect(prompt).toContain('"Company"');
      // Prompt should specify expected fields
      expect(prompt).toContain('first_name');
      expect(prompt).toContain('last_name');
      expect(prompt).toContain('email');
      expect(prompt).toContain('job_title');
      expect(prompt).toContain('company_name');
    });

    it('should produce a well-formed prompt for multi-person text', () => {
      const input =
        'Met with Sarah Chen (VP Engineering, TechCorp) and Bob Miller (CTO, DataSoft) at the conference.';
      const prompt = buildExtractionPrompt(input);

      expect(prompt).toContain(input);
      expect(prompt).toContain('JSON array');
      // Array format allows multiple entities
      expect(prompt).toContain('[{');
    });

    it('should produce a well-formed prompt for minimal text', () => {
      const input = 'john@example.com';
      const prompt = buildExtractionPrompt(input);

      expect(prompt).toContain(input);
      // Should still request JSON output
      expect(prompt).toContain('JSON');
      // Should handle empty results gracefully
      expect(prompt).toContain('return []');
    });

    it('should instruct the model to handle no-entity case', () => {
      expect(ENTITY_EXTRACTION_PROMPT).toContain('return []');
    });
  });

  describe('Email Signature Prompt (AC #6)', () => {
    it('should request all expected fields for a standard signature', () => {
      const signature =
        'Best regards,\nJohn Smith\nSenior Developer\nTech Corp\njohn@techcorp.com';
      const prompt = buildExtractionPrompt(signature, 'email_signature');

      expect(prompt).toContain(signature);
      // Template should request name, email, title, company
      expect(EMAIL_SIGNATURE_PROMPT).toContain('"name"');
      expect(EMAIL_SIGNATURE_PROMPT).toContain('"email"');
      expect(EMAIL_SIGNATURE_PROMPT).toContain('"title"');
      expect(EMAIL_SIGNATURE_PROMPT).toContain('"company"');
    });

    it('should handle a compact signature format', () => {
      const signature = 'Jane Doe | CTO | StartupX | jane@startupx.io';
      const prompt = buildExtractionPrompt(signature, 'email_signature');

      expect(prompt).toContain(signature);
      expect(prompt).toContain('JSON');
    });

    it('should handle a signature with phone number', () => {
      const signature =
        'Kind regards,\nMarie Dupont\nDirector of Sales\nGlobal Inc.\nTel: +33 1 23 45 67 89\nmarie@global.com';
      const prompt = buildExtractionPrompt(signature, 'email_signature');

      expect(prompt).toContain(signature);
    });

    it('should request JSON output format', () => {
      expect(EMAIL_SIGNATURE_PROMPT).toContain('JSON');
    });
  });

  describe('LinkedIn Bio Prompt (AC #5)', () => {
    it('should request all expected fields for a professional bio', () => {
      const bio =
        'VP of Product at TechCorp | Building AI-powered solutions | Expert in ML, NLP, Cloud Architecture';
      const prompt = buildExtractionPrompt(bio, 'linkedin_bio');

      expect(prompt).toContain(bio);
      // Template should request name, title, company, skills
      expect(LINKEDIN_BIO_PROMPT).toContain('"name"');
      expect(LINKEDIN_BIO_PROMPT).toContain('"title"');
      expect(LINKEDIN_BIO_PROMPT).toContain('"company"');
      expect(LINKEDIN_BIO_PROMPT).toContain('"skills"');
    });

    it('should handle a narrative-style bio', () => {
      const bio =
        'Passionate about clean code and sustainable tech. 10+ years leading engineering teams at Fortune 500 companies.';
      const prompt = buildExtractionPrompt(bio, 'linkedin_bio');

      expect(prompt).toContain(bio);
      expect(prompt).toContain('LinkedIn');
    });

    it('should handle a minimal headline bio', () => {
      const bio = 'Software Engineer at Google';
      const prompt = buildExtractionPrompt(bio, 'linkedin_bio');

      expect(prompt).toContain(bio);
    });

    it('should request JSON output format', () => {
      expect(LINKEDIN_BIO_PROMPT).toContain('JSON');
    });

    it('should request skills as an array', () => {
      expect(LINKEDIN_BIO_PROMPT).toContain('"skills": []');
    });
  });
});
