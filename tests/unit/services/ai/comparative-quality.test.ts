// SPDX-License-Identifier: EUPL-1.2
/**
 * Comparative Quality Tests (Story 29.5, Task 7)
 *
 * These tests document the expected quality differences between:
 * - SLM path (Gemma-3-1B-IT via TransformersProvider/AIProviderManager)
 * - LLM path (Ollama/cloud via LLMProviderRegistry)
 *
 * Since SLM output varies by model and hardware, these tests use mocked outputs
 * to document expected behavior differences, not to assert on real model quality.
 */

import { describe, it, expect } from 'vitest';

/**
 * Representative extraction inputs for testing
 */
const TEST_FIXTURES = {
  complexEmailSignature: `
Best regards,
Dr. Sarah J. Martinez, Ph.D.
Senior Vice President of Engineering
Quantum Dynamics International, Inc.
sarah.martinez@quantumdynamics.com
+1 (415) 555-0142
LinkedIn: linkedin.com/in/sarahmartinez
`,

  linkedInProfileText: `
Alexandre Dubois-Lefèvre
Chief Technology Officer at EuroTech Solutions GmbH
Paris Metropolitan Area · 500+ connections
Previously: Lead Architect at SAP, Senior Engineer at Capgemini
Education: École Polytechnique, MS Computer Science
Skills: Cloud Architecture, Kubernetes, Machine Learning
Contact: a.dubois@eurotech-solutions.eu
`,

  multiEntityParagraph: `
During yesterday's board meeting at Nexus Ventures LLC, CEO Michael Chang
introduced the new partnership with Stellar Dynamics Corp. CFO Lisa Nakamura
presented the Q3 financials, while CTO James O'Brien demonstrated the prototype.
The meeting was attended by external advisors: Dr. Emily Watson from Watson & Associates
and attorney Robert Kim from Kim Legal Group. Contact Michael at mchang@nexusventures.com
or Lisa at l.nakamura@nexusventures.com for follow-up.
`,

  ambiguousInput: `
The Apple store in San Francisco was visited by John Apple,
who works at Orange Inc. He met with Amazon delivery driver
named Jordan River near the Microsoft campus.
`,
};

describe('Comparative Quality Documentation', () => {
  describe('Complex email signatures', () => {
    // Documents what the SLM (regex-based fallback) typically extracts
    it('SLM: extracts basic entities from email signature via regex', () => {
      const text = TEST_FIXTURES.complexEmailSignature;

      // Regex extraction results (what the existing SLM/regex path captures)
      const regexEntities = {
        emails: text.match(
          /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g
        ),
        phones: text.match(
          /(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g
        ),
      };

      expect(regexEntities.emails).toContain(
        'sarah.martinez@quantumdynamics.com'
      );
      expect(regexEntities.phones).toHaveLength(1);
      // Regex path does NOT extract: title, company, name with honorifics
    });

    // Documents what the LLM path should extract (mocked expected output)
    it('LLM: expected to extract richer entities with context', () => {
      // This is the expected output format from an LLM like Llama3/Claude
      const expectedLlmOutput = {
        entities: [
          {
            name: 'Dr. Sarah J. Martinez',
            type: 'Contact',
            confidence: 0.95,
            fields: {
              first_name: 'Sarah',
              last_name: 'Martinez',
              title: 'Senior Vice President of Engineering',
              email: 'sarah.martinez@quantumdynamics.com',
              phone: '+1 (415) 555-0142',
            },
          },
          {
            name: 'Quantum Dynamics International',
            type: 'Company',
            confidence: 0.92,
            fields: {
              company_name: 'Quantum Dynamics International, Inc.',
            },
          },
        ],
      };

      // Quality advantages documented:
      // 1. Extracts full name with honorifics (Dr.)
      // 2. Associates email/phone with the correct person
      // 3. Extracts company name from context
      // 4. Identifies job title
      // 5. Higher confidence scores from contextual understanding
      expect(expectedLlmOutput.entities).toHaveLength(2);
      expect(expectedLlmOutput.entities[0].fields.title).toBe(
        'Senior Vice President of Engineering'
      );
      expect(expectedLlmOutput.entities[1].type).toBe('Company');
    });
  });

  describe('LinkedIn profile text', () => {
    it('SLM: regex captures limited entities from LinkedIn text', () => {
      const text = TEST_FIXTURES.linkedInProfileText;

      const emails = text.match(
        /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g
      );
      expect(emails).toContain('a.dubois@eurotech-solutions.eu');
      // Regex path: cannot associate email with person, misses company,
      // misses previous employment, misses education
    });

    it('LLM: expected to extract structured profile data', () => {
      const expectedLlmOutput = {
        entities: [
          {
            name: 'Alexandre Dubois-Lefèvre',
            type: 'Contact',
            confidence: 0.97,
            fields: {
              first_name: 'Alexandre',
              last_name: 'Dubois-Lefèvre',
              title: 'Chief Technology Officer',
              email: 'a.dubois@eurotech-solutions.eu',
            },
          },
          {
            name: 'EuroTech Solutions GmbH',
            type: 'Company',
            confidence: 0.93,
            fields: {
              company_name: 'EuroTech Solutions GmbH',
              industry: 'Technology',
            },
          },
        ],
      };

      // Quality advantages:
      // 1. Handles hyphenated international names
      // 2. Identifies current company vs. previous employers
      // 3. Extracts job title
      // 4. Higher confidence from contextual signals
      expect(expectedLlmOutput.entities[0].name).toBe(
        'Alexandre Dubois-Lefèvre'
      );
      expect(expectedLlmOutput.entities[0].fields.title).toBe(
        'Chief Technology Officer'
      );
    });
  });

  describe('Multi-entity paragraphs', () => {
    it('SLM: regex extracts some names but misses context', () => {
      const text = TEST_FIXTURES.multiEntityParagraph;

      const emails = text.match(
        /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g
      );
      expect(emails).toHaveLength(2);
      // Regex captures emails but cannot determine:
      // - Which person each email belongs to
      // - Company associations
      // - Roles (CEO, CFO, CTO, advisor, attorney)
    });

    it('LLM: expected to extract all entities with relationships', () => {
      const expectedLlmOutput = {
        entities: [
          {
            name: 'Michael Chang',
            type: 'Contact',
            confidence: 0.95,
            fields: { title: 'CEO', email: 'mchang@nexusventures.com' },
          },
          {
            name: 'Lisa Nakamura',
            type: 'Contact',
            confidence: 0.94,
            fields: { title: 'CFO', email: 'l.nakamura@nexusventures.com' },
          },
          {
            name: "James O'Brien",
            type: 'Contact',
            confidence: 0.92,
            fields: { title: 'CTO' },
          },
          {
            name: 'Dr. Emily Watson',
            type: 'Contact',
            confidence: 0.88,
            fields: { title: 'External Advisor' },
          },
          {
            name: 'Robert Kim',
            type: 'Contact',
            confidence: 0.87,
            fields: { title: 'Attorney' },
          },
          {
            name: 'Nexus Ventures LLC',
            type: 'Company',
            confidence: 0.95,
            fields: {},
          },
          {
            name: 'Stellar Dynamics Corp',
            type: 'Company',
            confidence: 0.9,
            fields: {},
          },
          {
            name: 'Watson & Associates',
            type: 'Company',
            confidence: 0.85,
            fields: {},
          },
          {
            name: 'Kim Legal Group',
            type: 'Company',
            confidence: 0.85,
            fields: {},
          },
        ],
      };

      // Quality advantages:
      // 1. Extracts 5 contacts vs ~2-3 via regex
      // 2. Extracts 4 companies including partnerships
      // 3. Associates titles and roles with correct people
      // 4. Associates emails with correct contacts
      // 5. Handles names with apostrophes (O'Brien) and honorifics (Dr.)
      expect(
        expectedLlmOutput.entities.filter((e) => e.type === 'Contact')
      ).toHaveLength(5);
      expect(
        expectedLlmOutput.entities.filter((e) => e.type === 'Company')
      ).toHaveLength(4);
    });
  });

  describe('Ambiguous inputs (fewer false positives expected from LLM)', () => {
    it('documents that LLMs distinguish entity names from common words', () => {
      // In the ambiguous input, "Apple" appears as both a company and a person's last name
      // "Orange" and "Amazon" are companies, "Jordan River" is a person (not a geographical feature)
      // "Microsoft" is a company name, not a person

      // SLM/regex would likely produce false positives:
      // - Matching "Apple" as a company when "John Apple" is a person
      // - Not distinguishing "Amazon delivery driver" as an Amazon employee vs Amazon entity

      // LLM expected behavior: fewer false positives through contextual understanding
      const expectedLlmEntities = [
        { name: 'John Apple', type: 'Contact', confidence: 0.9 },
        { name: 'Jordan River', type: 'Contact', confidence: 0.85 },
        { name: 'Orange Inc', type: 'Company', confidence: 0.88 },
        // "Apple store" → retail location, not extracted as Company entity
        // "Amazon" → mentioned in context of delivery, could be extracted as Company
        // "Microsoft" → mentioned as location reference, lower confidence
      ];

      expect(
        expectedLlmEntities.filter((e) => e.type === 'Contact')
      ).toHaveLength(2);
      expect(
        expectedLlmEntities.find((e) => e.name === 'John Apple')
      ).toBeDefined();
    });
  });
});
