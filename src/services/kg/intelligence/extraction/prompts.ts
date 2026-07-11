// SPDX-License-Identifier: EUPL-1.2
/**
 * Prompt templates for entity extraction using Gemma-3-1B-IT
 *
 * Designed for on-device inference with gemma-3-1b-it-ONNX model via @huggingface/transformers.
 * These prompts are optimized for the model's instruction-following capabilities.
 */
import { truncateAtBoundary } from '../../transformers/helpers/truncationLimits';

/**
 * Main extraction prompt template
 * Optimized for Gemma instruct model which prefers clear, structured instructions
 */
export const ENTITY_EXTRACTION_PROMPT = `Extract contact and company information from the following text.
Return a JSON array of entities with this format:
[{"type": "Contact" or "Company", "name": "full name", "properties": {"first_name": "", "last_name": "", "email": "", "job_title": "", "company_name": ""}}]

Only include entities you are confident about. If no entities found, return [].

Text: {input_text}

Extracted entities:`;

/**
 * Minimal extraction prompt for email signatures
 */
export const EMAIL_SIGNATURE_PROMPT = `Extract the person's name, email, job title, and company from this email signature.
Return JSON: {"name": "", "email": "", "title": "", "company": ""}

Signature: {input_text}

Extracted:`;

/**
 * LinkedIn bio extraction prompt
 */
export const LINKEDIN_BIO_PROMPT = `Extract professional details from this LinkedIn bio.
Return JSON: {"name": "", "title": "", "company": "", "skills": []}

Bio: {input_text}

Extracted:`;

/**
 * Build extraction prompt from template
 */
export function buildExtractionPrompt(
  text: string,
  context?: 'email_signature' | 'linkedin_bio' | 'general'
): string {
  const template = getPromptTemplate(context);
  return template.replace('{input_text}', truncateText(text));
}

/**
 * Get appropriate prompt template based on context
 */
function getPromptTemplate(context?: string): string {
  switch (context) {
    case 'email_signature':
      return EMAIL_SIGNATURE_PROMPT;
    case 'linkedin_bio':
      return LINKEDIN_BIO_PROMPT;
    default:
      return ENTITY_EXTRACTION_PROMPT;
  }
}

/**
 * Truncate text to fit the prompt budget (Story 51.5, AC6 — unified with
 * `transformers/helpers/truncationLimits`). Gemma-3-1B-IT's context is 32K
 * TOKENS (~128K chars); the 8000-char cap here is a latency/prompt-overhead
 * budget, not the context ceiling. Boundary-aware: never slices mid-word.
 */
function truncateText(text: string, maxLength = 8000): string {
  return truncateAtBoundary(text, maxLength);
}

/**
 * Detect context from text content
 */
export function detectTextContext(
  text: string
): 'email_signature' | 'linkedin_bio' | 'general' {
  const lowerText = text.toLowerCase();

  // Email signature indicators
  if (
    lowerText.includes('best regards') ||
    lowerText.includes('sincerely') ||
    lowerText.includes('kind regards') ||
    lowerText.includes('tel:') ||
    lowerText.includes('mobile:') ||
    lowerText.includes('phone:')
  ) {
    return 'email_signature';
  }

  // LinkedIn indicators
  if (
    lowerText.includes('linkedin') ||
    lowerText.includes('connections') ||
    lowerText.includes('building') ||
    lowerText.includes('passionate about') ||
    text.includes('|') // Common in LinkedIn headlines
  ) {
    return 'linkedin_bio';
  }

  return 'general';
}
