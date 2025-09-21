/**
 * AI Response Parser Module
 *
 * Handles response parsing, sanitization, and extraction of structured data
 */

import { logger } from '../../utils/logger';
import type { Contact } from '../../types/database';
import { EnhancementResult, Relationship } from '../../types/database';
import { DuplicateCheckResult } from './types';

/**
 * AIResponseParser handles parsing and sanitization of AI responses
 */
export class AIResponseParser {
  /**
   * Parse enhancement output from AI response
   */
  parseEnhancementOutput(
    output: string,
    originalContact: Contact
  ): {
    enhancedContact: Contact;
    changes: EnhancementResult[];
    relationships: Relationship[];
  } {
    try {
      // Try to extract JSON if present
      const jsonMatch = output.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return this.processEnhancementData(parsed, originalContact);
      }

      // Otherwise, extract information from text
      return this.extractEnhancementFromText(output, originalContact);
    } catch (error) {
      logger.error('[AIResponseParser] Failed to parse enhancement output', { error });
      return {
        enhancedContact: originalContact,
        changes: [],
        relationships: [],
      };
    }
  }

  /**
   * Parse duplicate check response
   */
  parseDuplicateCheckResponse(
    response: string,
    potentialDuplicates: any[]
  ): DuplicateCheckResult {
    try {
      // Extract JSON from the response
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in response');
      }

      const llmDecision = JSON.parse(jsonMatch[0]);

      // Validate and normalize the response
      const isDuplicate = llmDecision.isDuplicate === true;
      const confidence = Math.min(100, Math.max(0, llmDecision.confidence || 0));
      const reasoning = llmDecision.reasoning || 'LLM analysis completed';

      const result: DuplicateCheckResult = {
        hasDuplicates: isDuplicate,
        confidence,
        possibleDuplicates: [],
        reasoning,
      };

      // If duplicate found, add it to possibleDuplicates
      if (isDuplicate && llmDecision.duplicateIndex != null) {
        const dupIdx = llmDecision.duplicateIndex - 1; // Convert to 0-based index
        if (dupIdx >= 0 && dupIdx < potentialDuplicates.length) {
          const duplicate = potentialDuplicates[dupIdx];
          result.possibleDuplicates = [{
            id: duplicate.id,
            name: `${duplicate.first_name || ''} ${duplicate.last_name || ''}`.trim(),
            email: duplicate.email || '',
            phone: duplicate.phone || '',
            company: duplicate.company || '',
            confidence,
            matchingFields: ['llm-verified'],
          }];
        }
      }

      return result;
    } catch (error) {
      logger.warn('[AIResponseParser] Failed to parse duplicate check response', {
        error,
        responseSnippet: response.substring(0, 200),
      });

      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: 'Could not parse LLM response',
      };
    }
  }

  /**
   * Extract JSON from a text response
   */
  extractJSON<T = any>(response: string): T | null {
    try {
      // Try multiple patterns to find JSON
      const patterns = [
        /\{[\s\S]*\}/,  // Standard JSON object
        /\[[\s\S]*\]/,  // JSON array
        /```json\s*([\s\S]*?)\s*```/,  // Markdown code block
        /```\s*([\s\S]*?)\s*```/,  // Generic code block
      ];

      for (const pattern of patterns) {
        const match = response.match(pattern);
        if (match) {
          const jsonStr = match[1] || match[0];
          try {
            return JSON.parse(jsonStr);
          } catch {
            continue;
          }
        }
      }

      return null;
    } catch (error) {
      logger.error('[AIResponseParser] Failed to extract JSON', { error });
      return null;
    }
  }

  /**
   * Sanitize response text
   */
  sanitizeResponse(response: string): string {
    // Remove excessive whitespace
    let sanitized = response.trim().replace(/\s+/g, ' ');

    // Remove potential sensitive information patterns
    const sensitivePatterns = [
      /\b[A-Z0-9]{20,}\b/g,  // API keys
      /Bearer\s+[A-Za-z0-9\-._~+\/]+=*/g,  // Bearer tokens
      /\b[a-f0-9]{64}\b/g,  // SHA256 hashes
    ];

    for (const pattern of sensitivePatterns) {
      sanitized = sanitized.replace(pattern, '[REDACTED]');
    }

    return sanitized;
  }

  /**
   * Parse email template response
   */
  parseEmailTemplate(response: string): string {
    // Clean up common AI response artifacts
    let template = response
      .replace(/^(Here's|Here is|I've created|I have created).*?:\s*/i, '')
      .replace(/^(Email Template|Template):\s*/i, '')
      .trim();

    // Ensure we have a subject line
    if (!template.toLowerCase().includes('subject:')) {
      template = `Subject: [Please add subject]\n\n${template}`;
    }

    return template;
  }

  /**
   * Parse summary response
   */
  parseSummary(response: string): string {
    // Clean up common AI response artifacts
    let summary = response
      .replace(/^(Here's|Here is|Summary|The summary).*?:\s*/i, '')
      .trim();

    // Add markdown formatting if not present
    if (!summary.includes('#')) {
      const lines = summary.split('\n');
      if (lines.length > 0) {
        lines[0] = `## ${lines[0]}`;
      }
      summary = lines.join('\n');
    }

    return summary;
  }

  /**
   * Process structured enhancement data
   */
  private processEnhancementData(
    data: any,
    originalContact: Contact
  ): {
    enhancedContact: Contact;
    changes: EnhancementResult[];
    relationships: Relationship[];
  } {
    const changes: EnhancementResult[] = [];
    const relationships: Relationship[] = [];
    const enhancedContact = { ...originalContact };

    // Process suggested enhancements
    if (data.enhancements) {
      for (const [field, value] of Object.entries(data.enhancements)) {
        if (value && value !== (originalContact as any)[field]) {
          changes.push({
            field,
            oldValue: (originalContact as any)[field] || null,
            newValue: String(value),
            confidence: data.confidence?.[field] || 0.5,
          } as EnhancementResult);
          (enhancedContact as any)[field] = value;
        }
      }
    }

    // Process relationships
    if (Array.isArray(data.relationships)) {
      relationships.push(...data.relationships.map((rel: any) => ({
        id: rel.id || '',
        type: rel.type || 'colleague',
        person: {
          id: rel.related_contact_id,
          name: rel.name || '',
          job_title: rel.job_title,
          company: rel.company,
        },
        confidence: rel.confidence || 0.5,
      } as Relationship)));
    }

    return { enhancedContact, changes, relationships };
  }

  /**
   * Extract enhancement information from unstructured text
   */
  private extractEnhancementFromText(
    text: string,
    originalContact: Contact
  ): {
    enhancedContact: Contact;
    changes: EnhancementResult[];
    relationships: Relationship[];
  } {
    const changes: EnhancementResult[] = [];
    const enhancedContact = { ...originalContact };

    // Extract company if mentioned and not present
    if (!originalContact.company) {
      const companyMatch = text.match(/(?:works? at|employed by|company:?)\s+([A-Z][A-Za-z0-9\s&.,-]+)/i);
      if (companyMatch) {
        const company = companyMatch[1].trim();
        changes.push({
          field: 'company',
          oldValue: null,
          newValue: company,
          confidence: 0.7,
        } as EnhancementResult);
        enhancedContact.company = company;
      }
    }

    // Extract job title if mentioned and not present
    if (!originalContact.job_title) {
      const titleMatch = text.match(/(?:title|position|role):?\s+([A-Z][A-Za-z\s]+(?:Manager|Director|Engineer|Developer|Designer|Analyst|Executive|Officer|Lead|Senior|Junior))/i);
      if (titleMatch) {
        const title = titleMatch[1].trim();
        changes.push({
          field: 'job_title',
          oldValue: null,
          newValue: title,
          confidence: 0.7,
        } as EnhancementResult);
        enhancedContact.job_title = title;
      }
    }

    // Extract location if mentioned
    const locationMatch = text.match(/(?:located in|based in|from|location:?)\s+([A-Z][A-Za-z\s,]+)/i);
    if (locationMatch && !originalContact.location) {
      const location = locationMatch[1].trim();
      changes.push({
        field: 'location',
        oldValue: null,
        newValue: location,
        confidence: 0.6,
      } as EnhancementResult);
      enhancedContact.location = location;
    }

    return { enhancedContact, changes, relationships: [] };
  }

  /**
   * Validate JSON structure
   */
  validateJSONStructure(json: any, requiredFields: string[]): boolean {
    if (!json || typeof json !== 'object') {
      return false;
    }

    return requiredFields.every(field => field in json);
  }

  /**
   * Parse error response to extract meaningful message
   */
  parseErrorResponse(error: any): string {
    if (typeof error === 'string') {
      return error;
    }

    if (error?.message) {
      return error.message;
    }

    if (error?.error?.message) {
      return error.error.message;
    }

    return 'An unknown error occurred';
  }
}