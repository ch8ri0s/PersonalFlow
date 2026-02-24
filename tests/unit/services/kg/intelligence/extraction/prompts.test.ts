/**
 * Extraction Prompts Unit Tests
 */

import { describe, it, expect } from 'vitest';
import {
  ENTITY_EXTRACTION_PROMPT,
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

  it('should truncate very long text', () => {
    const longText = 'A'.repeat(2000);
    const prompt = buildExtractionPrompt(longText);

    // Text should be truncated
    expect(prompt.length).toBeLessThan(longText.length);
    expect(prompt).toContain('...');
  });

  it('should not truncate short text', () => {
    const shortText = 'John Doe';
    const prompt = buildExtractionPrompt(shortText);

    expect(prompt).toContain(shortText);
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
