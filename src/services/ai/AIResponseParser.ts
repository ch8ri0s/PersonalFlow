/**
 * AI Response Parser Module
 *
 * Handles response parsing, sanitization, and extraction of structured data
 * with comprehensive input validation and security measures
 */

import { logger } from '../../utils/logger';
import type { Contact } from '../../types/database';
import { EnhancementResult, Relationship } from '../../types/database';
import { DuplicateCheckResult } from './types';

// Maximum response size to prevent memory exhaustion (10MB)
const MAX_RESPONSE_SIZE = 10 * 1024 * 1024;

// Maximum JSON parse depth to prevent stack overflow
const MAX_JSON_DEPTH = 10;

/**
 * AIResponseParser handles parsing and sanitization of AI responses
 * with comprehensive security measures and input validation
 */
export class AIResponseParser {
  private readonly maxResponseSize: number;
  private readonly maxJsonDepth: number;

  constructor(
    maxResponseSize: number = MAX_RESPONSE_SIZE,
    maxJsonDepth: number = MAX_JSON_DEPTH
  ) {
    this.maxResponseSize = maxResponseSize;
    this.maxJsonDepth = maxJsonDepth;
  }

  /**
   * Parse enhancement output from AI response with validation
   */
  parseEnhancementOutput(
    output: string,
    originalContact: Contact
  ): {
    enhancedContact: Contact;
    changes: EnhancementResult[];
    relationships: Relationship[];
  } {
    // Input validation
    if (!this.validateInput(output, 'enhancement output')) {
      return this.getDefaultEnhancementResult(originalContact);
    }

    if (!originalContact || typeof originalContact !== 'object') {
      logger.error('[AIResponseParser] Invalid contact object provided');
      return this.getDefaultEnhancementResult(originalContact);
    }

    try {
      // Sanitize output before processing
      const sanitizedOutput = this.sanitizeResponse(output);

      // Try to extract JSON if present
      const jsonData = this.safeJsonExtract(sanitizedOutput);
      if (jsonData) {
        return this.processEnhancementData(jsonData, originalContact);
      }

      // Otherwise, extract information from text
      return this.extractEnhancementFromText(sanitizedOutput, originalContact);
    } catch (error) {
      logger.error('[AIResponseParser] Failed to parse enhancement output', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return this.getDefaultEnhancementResult(originalContact);
    }
  }

  /**
   * Parse duplicate check response with validation
   */
  parseDuplicateCheckResponse(
    response: string,
    potentialDuplicates: any[]
  ): DuplicateCheckResult {
    // Input validation
    if (!this.validateInput(response, 'duplicate check response')) {
      return this.getDefaultDuplicateCheckResult('Invalid response input');
    }

    if (!Array.isArray(potentialDuplicates)) {
      logger.warn('[AIResponseParser] Invalid potentialDuplicates input');
      return this.getDefaultDuplicateCheckResult('Invalid duplicates array');
    }

    try {
      // Sanitize response before parsing
      const sanitizedResponse = this.sanitizeResponse(response);

      // Safe JSON extraction
      const llmDecision = this.safeJsonExtract(sanitizedResponse);
      if (!llmDecision) {
        throw new Error('No valid JSON found in response');
      }

      // Validate LLM decision structure
      if (!this.validateLLMDecision(llmDecision)) {
        throw new Error('Invalid LLM decision structure');
      }

      // Validate and normalize the response
      const isDuplicate = llmDecision.isDuplicate === true;
      const confidence = Math.min(100, Math.max(0, Number(llmDecision.confidence) || 0));
      const reasoning = String(llmDecision.reasoning || 'LLM analysis completed').substring(0, 500);

      const result: DuplicateCheckResult = {
        hasDuplicates: isDuplicate,
        confidence,
        possibleDuplicates: [],
        reasoning: this.sanitizeText(reasoning),
      };

      // If duplicate found, add it to possibleDuplicates with validation
      if (isDuplicate && llmDecision.duplicateIndex != null) {
        const dupIdx = Number(llmDecision.duplicateIndex) - 1; // Convert to 0-based index
        if (dupIdx >= 0 && dupIdx < potentialDuplicates.length) {
          const duplicate = potentialDuplicates[dupIdx];
          result.possibleDuplicates = [{
            id: this.sanitizeText(duplicate.id || ''),
            name: this.sanitizeText(`${duplicate.first_name || ''} ${duplicate.last_name || ''}`.trim()),
            email: this.sanitizeText(duplicate.email || ''),
            phone: this.sanitizeText(duplicate.phone || ''),
            company: this.sanitizeText(duplicate.company || ''),
            confidence,
            matchingFields: ['llm-verified'],
          }];
        }
      }

      return result;
    } catch (error) {
      logger.warn('[AIResponseParser] Failed to parse duplicate check response', {
        error: error instanceof Error ? error.message : 'Unknown error',
        responseSnippet: response.substring(0, 200),
      });

      return this.getDefaultDuplicateCheckResult('Could not parse LLM response');
    }
  }

  /**
   * Extract JSON from a text response with security measures
   */
  extractJSON<T = any>(response: string): T | null {
    if (!this.validateInput(response, 'JSON extraction')) {
      return null;
    }

    try {
      // Sanitize before extraction
      const sanitized = this.sanitizeResponse(response);

      // Try multiple patterns to find JSON
      const patterns = [
        /\{[\s\S]*\}/,  // Standard JSON object
        /\[[\s\S]*\]/,  // JSON array
        /```json\s*([\s\S]*?)\s*```/,  // Markdown code block
        /```\s*([\s\S]*?)\s*```/,  // Generic code block
      ];

      for (const pattern of patterns) {
        const match = sanitized.match(pattern);
        if (match) {
          const jsonStr = match[1] || match[0];
          const parsed = this.safeJsonParse(jsonStr);
          if (parsed) {
            return parsed as T;
          }
        }
      }

      return null;
    } catch (error) {
      logger.error('[AIResponseParser] Failed to extract JSON', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return null;
    }
  }

  /**
   * Sanitize response text with comprehensive security measures
   */
  sanitizeResponse(response: string): string {
    if (!response || typeof response !== 'string') {
      return '';
    }

    // Limit response size
    let sanitized = response.substring(0, this.maxResponseSize);

    // Remove control characters except newlines and tabs
    sanitized = sanitized.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

    // Remove excessive whitespace
    sanitized = sanitized.trim().replace(/\s+/g, ' ');

    // Remove potential sensitive information patterns
    const sensitivePatterns = [
      /\b[A-Z0-9]{20,}\b/g,  // API keys
      /Bearer\s+[A-Za-z0-9\-._~+\/]+=*/g,  // Bearer tokens
      /\b[a-f0-9]{64}\b/g,  // SHA256 hashes
      /-----BEGIN [A-Z ]+-----[\s\S]*?-----END [A-Z ]+-----/g,  // Private keys
      /\b(?:\d{4}[\s-]?){3}\d{4}\b/g,  // Credit card numbers
      /\b\d{3}-\d{2}-\d{4}\b/g,  // SSN
    ];

    for (const pattern of sensitivePatterns) {
      sanitized = sanitized.replace(pattern, '[REDACTED]');
    }

    return sanitized;
  }

  /**
   * Parse email template response with sanitization
   */
  parseEmailTemplate(response: string): string {
    if (!this.validateInput(response, 'email template')) {
      return 'Subject: [Error]\n\nFailed to generate template';
    }

    // Sanitize response
    let template = this.sanitizeResponse(response);

    // Clean up common AI response artifacts
    template = template
      .replace(/^(Here's|Here is|I've created|I have created).*?:\s*/i, '')
      .replace(/^(Email Template|Template):\s*/i, '')
      .trim();

    // Ensure we have a subject line
    if (!template.toLowerCase().includes('subject:')) {
      template = `Subject: [Please add subject]\n\n${template}`;
    }

    // Limit template length
    return template.substring(0, 5000);
  }

  /**
   * Parse summary response with sanitization
   */
  parseSummary(response: string): string {
    if (!this.validateInput(response, 'summary')) {
      return '## Summary\n\nFailed to generate summary';
    }

    // Sanitize response
    let summary = this.sanitizeResponse(response);

    // Clean up common AI response artifacts
    summary = summary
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

    // Limit summary length
    return summary.substring(0, 3000);
  }

  /**
   * Validate input before processing
   */
  private validateInput(input: any, context: string): boolean {
    if (!input) {
      logger.warn(`[AIResponseParser] No input provided for ${context}`);
      return false;
    }

    if (typeof input !== 'string') {
      logger.warn(`[AIResponseParser] Invalid input type for ${context}`, {
        type: typeof input
      });
      return false;
    }

    if (input.length > this.maxResponseSize) {
      logger.warn(`[AIResponseParser] Input too large for ${context}`, {
        size: input.length,
        maxSize: this.maxResponseSize
      });
      return false;
    }

    return true;
  }

  /**
   * Safe JSON parsing with depth limit
   */
  private safeJsonParse(jsonStr: string): any {
    try {
      // Check for obvious issues
      if (jsonStr.length > this.maxResponseSize) {
        throw new Error('JSON string too large');
      }

      // Check nesting depth (simple check)
      const depthCheck = jsonStr.match(/[{[]/g);
      if (depthCheck && depthCheck.length > this.maxJsonDepth * 10) {
        throw new Error('JSON nesting too deep');
      }

      return JSON.parse(jsonStr);
    } catch (error) {
      logger.debug('[AIResponseParser] Failed to parse JSON', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return null;
    }
  }

  /**
   * Safe JSON extraction from text
   */
  private safeJsonExtract(text: string): any {
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return null;
    }
    return this.safeJsonParse(jsonMatch[0]);
  }

  /**
   * Sanitize individual text fields
   */
  private sanitizeText(text: string, maxLength: number = 500): string {
    if (!text || typeof text !== 'string') {
      return '';
    }

    return text
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '') // Remove control chars
      .trim()
      .substring(0, maxLength);
  }

  /**
   * Validate LLM decision structure
   */
  private validateLLMDecision(decision: any): boolean {
    if (!decision || typeof decision !== 'object') {
      return false;
    }

    // Check for required fields
    if (!('isDuplicate' in decision)) {
      return false;
    }

    // Validate field types
    if (typeof decision.isDuplicate !== 'boolean' &&
        decision.isDuplicate !== 'true' &&
        decision.isDuplicate !== 'false') {
      return false;
    }

    if ('confidence' in decision &&
        (isNaN(Number(decision.confidence)) ||
         Number(decision.confidence) < 0 ||
         Number(decision.confidence) > 100)) {
      return false;
    }

    return true;
  }

  /**
   * Get default enhancement result
   */
  private getDefaultEnhancementResult(originalContact: Contact): {
    enhancedContact: Contact;
    changes: EnhancementResult[];
    relationships: Relationship[];
  } {
    return {
      enhancedContact: originalContact || {} as Contact,
      changes: [],
      relationships: [],
    };
  }

  /**
   * Get default duplicate check result
   */
  private getDefaultDuplicateCheckResult(reasoning: string): DuplicateCheckResult {
    return {
      hasDuplicates: false,
      confidence: 0,
      possibleDuplicates: [],
      reasoning: this.sanitizeText(reasoning),
    };
  }

  /**
   * Process structured enhancement data with validation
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

    // Process suggested enhancements with validation
    if (data.enhancements && typeof data.enhancements === 'object') {
      for (const [field, value] of Object.entries(data.enhancements)) {
        if (value && value !== (originalContact as any)[field]) {
          // Sanitize field name and value
          const sanitizedField = this.sanitizeText(field, 50);
          const sanitizedValue = this.sanitizeText(String(value), 500);

          changes.push({
            field: sanitizedField,
            oldValue: (originalContact as any)[field] || null,
            newValue: sanitizedValue,
            confidence: data.confidence?.[field] || 0.5,
          } as EnhancementResult);
          (enhancedContact as any)[sanitizedField] = sanitizedValue;
        }
      }
    }

    // Process relationships with validation
    if (Array.isArray(data.relationships)) {
      relationships.push(...data.relationships
        .slice(0, 50) // Limit number of relationships
        .map((rel: any) => ({
          id: this.sanitizeText(rel.id || ''),
          type: this.sanitizeText(rel.type || 'colleague', 50),
          person: {
            id: this.sanitizeText(rel.related_contact_id),
            name: this.sanitizeText(rel.name || '', 100),
            job_title: this.sanitizeText(rel.job_title, 100),
            company: this.sanitizeText(rel.company, 100),
          },
          confidence: Math.min(1, Math.max(0, Number(rel.confidence) || 0.5)),
        } as Relationship))
      );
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

    // Sanitize text before extraction
    const sanitizedText = this.sanitizeResponse(text);

    // Extract company if mentioned and not present
    if (!originalContact.company) {
      const companyMatch = sanitizedText.match(/(?:works? at|employed by|company:?)\s+([A-Z][A-Za-z0-9\s&.,-]+)/i);
      if (companyMatch) {
        const company = this.sanitizeText(companyMatch[1].trim(), 100);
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
      const titleMatch = sanitizedText.match(/(?:title|position|role):?\s+([A-Z][A-Za-z\s]+(?:Manager|Director|Engineer|Developer|Designer|Analyst|Executive|Officer|Lead|Senior|Junior))/i);
      if (titleMatch) {
        const title = this.sanitizeText(titleMatch[1].trim(), 100);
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
    const locationMatch = sanitizedText.match(/(?:located in|based in|from|location:?)\s+([A-Z][A-Za-z\s,]+)/i);
    if (locationMatch && !originalContact.location) {
      const location = this.sanitizeText(locationMatch[1].trim(), 100);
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
      return this.sanitizeText(error, 200);
    }

    if (error?.message) {
      return this.sanitizeText(error.message, 200);
    }

    if (error?.error?.message) {
      return this.sanitizeText(error.error.message, 200);
    }

    return 'An unknown error occurred';
  }
}