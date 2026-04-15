// SPDX-License-Identifier: EUPL-1.2
/**
 * Natural Language Query Prompt Templates (Story 29.3)
 *
 * System and retry prompts for translating user questions into KGQueryPlan objects.
 * The system prompt includes KG schema context and the expected JSON output format.
 *
 * SECURITY: The system prompt describes the schema but NEVER includes actual contact
 * data. Only structural metadata (entity types, relation types) is included.
 */

import {
  ALLOWED_ENTITY_TYPES,
  ALLOWED_RELATION_TYPES,
  ALLOWED_QUERY_TYPES,
  ALLOWED_SORT_FIELDS,
} from './nl-query-types';

/**
 * Build the system prompt that teaches the LLM the KG schema and expected output format.
 */
export function buildSystemPrompt(): string {
  return `You are a query planner for a Knowledge Graph CRM. Your ONLY job is to translate a user's natural language question into a structured JSON query plan.

## Knowledge Graph Schema

Entity types: ${ALLOWED_ENTITY_TYPES.join(', ')}
Relation types: ${ALLOWED_RELATION_TYPES.join(', ')}

Entities have properties like name, email, phone, job_title, company_name, etc.
Relations connect entities (e.g., a Contact "works_at" a Company).

## Query Types

- "fts": Full-text search — best for name/keyword lookups (e.g., "find John Smith")
- "semantic": Semantic search — best for conceptual queries (e.g., "people in marketing")
- "graph": Graph traversal — best for relationship queries (e.g., "Who works at Google?")

## Output Format

Respond with ONLY a JSON object matching this exact schema:

{
  "query_type": "fts" | "semantic" | "graph",
  "search_terms": ["term1", "term2"],
  "entity_types": ["Contact" | "Company" | "Note" | "Tag"],
  "filters": {
    "relation_type": "${ALLOWED_RELATION_TYPES.join('" | "')}" (optional),
    "company_name": "string" (optional),
    "date_range": { "start": "ISO datetime", "end": "ISO datetime" } (optional),
    "last_interaction_before_days": number (optional, e.g., 180 for 6 months)
  },
  "sort_by": "${ALLOWED_SORT_FIELDS.join('" | "')}" (optional)
}

## Rules

1. Use "graph" query_type when the question involves relationships (works at, knows, reported to, etc.)
2. Use "fts" for specific name/keyword searches
3. Use "semantic" for conceptual or fuzzy queries
4. search_terms should contain the key search words, NOT the full question
5. entity_types must include at least one type
6. Only use filter keys listed above — no custom filters
7. For time-based queries like "haven't spoken to in 6 months", use last_interaction_before_days: 180
8. Respond with ONLY the JSON object, no explanation or markdown`;
}

/**
 * Build the user prompt from a natural language question.
 */
export function buildUserPrompt(question: string): string {
  return `Translate this question into a query plan:\n\n${question}`;
}

/**
 * Build a retry prompt when Zod validation fails.
 * Includes the validation error so the LLM can self-correct.
 */
export function buildRetryPrompt(
  question: string,
  validationError: string
): string {
  return `Your previous response was invalid JSON or did not match the required schema.

Validation error: ${validationError}

IMPORTANT:
- query_type must be one of: ${ALLOWED_QUERY_TYPES.join(', ')}
- entity_types must be from: ${ALLOWED_ENTITY_TYPES.join(', ')}
- relation_type must be from: ${ALLOWED_RELATION_TYPES.join(', ')}
- sort_by must be from: ${ALLOWED_SORT_FIELDS.join(', ')}
- Respond with ONLY valid JSON, no markdown code blocks

Original question: ${question}`;
}
