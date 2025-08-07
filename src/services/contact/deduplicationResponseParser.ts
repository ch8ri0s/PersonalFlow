import { logger } from '../../utils/logger';
import { UnifiedContactFormData, DuplicateCheckResult, DuplicateContact } from '../../renderer/src/types/UnifiedContactModal';
import { Contact } from '../../types';

/**
 * Helper functions for parsing LLM deduplication responses
 */

/**
 * Parse LLM response into structured result
 */
export function parseLLMResponse(
  response: any,
  newContact: UnifiedContactFormData,
  existingContacts: Contact[]
): DuplicateCheckResult {
  try {
    logger.info('🔍 DEDUPLICATION: Received LLM response', { 
      responseType: typeof response,
      isObject: typeof response === 'object',
      isString: typeof response === 'string',
      hasTextProperty: response && typeof response === 'object' && 'text' in response,
      hasContentProperty: response && typeof response === 'object' && 'content' in response,
      responseKeys: typeof response === 'object' ? Object.keys(response || {}) : null,
      response: response
    });

    // Extract response string
    const responseStr = extractResponseString(response);
    
    logger.info('🔍 DEDUPLICATION: Parsing LLM response string', { 
      responseLength: responseStr.length,
      responsePreview: responseStr.substring(0, 200) + '...'
    });
    
    // Try to extract and parse JSON
    const jsonStr = extractJsonFromResponse(responseStr);
    
    if (jsonStr) {
      return parseJsonContent(jsonStr);
    } else {
      // Fallback to text-based parsing
      logger.warn('🔍 DEDUPLICATION: No JSON found, attempting text-based analysis', { 
        responsePreview: responseStr.substring(0, 300)
      });
      
      return parseTextResponse(responseStr, newContact, existingContacts);
    }
  } catch (error) {
    logger.error('🔍 DEDUPLICATION: Failed to parse LLM response', { 
      error: error instanceof Error ? error.message : 'Unknown error',
      responseType: typeof response,
      responsePreview: typeof response === 'string' ? response.substring(0, 200) : String(response).substring(0, 200)
    });
    throw new Error(`Failed to parse LLM response: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Extract response string from various response formats
 */
function extractResponseString(response: any): string {
  if (typeof response === 'string') {
    return response;
  }
  
  if (response && typeof response === 'object') {
    // Try common properties that might contain the actual response
    const possibleKeys = ['text', 'content', 'message', 'response', 'output', 'result'];
    
    for (const key of possibleKeys) {
      if (key in response && response[key]) {
        return String(response[key]);
      }
    }
    
    // If it's already a JSON object, try to use it directly
    try {
      const jsonResult = parseJsonContent(JSON.stringify(response));
      logger.info('🔍 DEDUPLICATION: Successfully parsed object as JSON', { result: jsonResult });
      return JSON.stringify(response);
    } catch {
      return JSON.stringify(response);
    }
  }
  
  return String(response);
}

/**
 * Extract JSON from response string with multiple strategies
 */
function extractJsonFromResponse(responseStr: string): string | null {
  // Try multiple JSON extraction patterns
  const patterns = [
    /```json\n(.*?)\n```/s,      // Standard markdown JSON block
    /```json(.*?)```/s,          // JSON block without newlines
    /```\n?(.*?)\n?```/s,        // Generic code block
    /\{[\s\S]*\}/                // Raw JSON object
  ];
  
  for (const pattern of patterns) {
    const match = responseStr.match(pattern);
    if (match) {
      let jsonStr = match[1] || match[0];
      
      // Clean up the matched JSON
      if (jsonStr.startsWith('```')) {
        jsonStr = jsonStr.replace(/```(?:json)?\n?|\n?```/g, '');
      }
      
      // Validate it's actually JSON
      try {
        JSON.parse(jsonStr);
        return jsonStr;
      } catch {
        continue;
      }
    }
  }
  
  return null;
}

/**
 * Parse JSON content and validate structure
 */
function parseJsonContent(jsonStr: string): DuplicateCheckResult {
  const parsed = JSON.parse(jsonStr);
  
  // Validate response structure
  if (typeof parsed.hasDuplicates !== 'boolean' || typeof parsed.confidence !== 'number') {
    throw new Error('Invalid response structure from LLM');
  }

  return {
    hasDuplicates: parsed.hasDuplicates,
    confidence: Math.min(100, Math.max(0, parsed.confidence)), // Clamp to 0-100
    possibleDuplicates: (parsed.possibleDuplicates || []).map((dup: any) => ({
      id: dup.id || '',
      name: dup.name || '',
      email: dup.email || '',
      phone: dup.phone || '',
      company: dup.company || '',
      confidence: Math.min(100, Math.max(0, dup.confidence || 0)),
      matchingFields: dup.matchingFields || [],
    } as DuplicateContact)),
    reasoning: parsed.reasoning || 'No reasoning provided'
  };
}

/**
 * Parse plain text response when LLM doesn't return JSON
 */
function parseTextResponse(
  responseStr: string, 
  newContact: UnifiedContactFormData, 
  existingContacts: Contact[]
): DuplicateCheckResult {
  logger.info('🔍 DEDUPLICATION: Attempting text-based parsing for non-JSON response');
  
  const response = responseStr.toLowerCase();
  
  // Analyze response for duplicate indicators
  const analysis = analyzeTextForDuplicates(response);
  
  logger.debug('🔍 DEDUPLICATION: Text analysis result', {
    analysis,
    responsePreview: responseStr.substring(0, 100)
  });
  
  // Check if this is a generic fallback response or if we should use fuzzy matching
  const isGenericResponse = response.includes('unable to process') || 
                           response.includes('not properly configured') ||
                           response.includes('analyze new contacts against existing') ||
                           response.includes('professional contact deduplication system') ||
                           response.includes('the system will analyze the new contact') ||
                           responseStr.length < 100; // Very short responses are likely generic
  
  // Use enhanced fuzzy matching if: confidence is 0, generic response, or confidence is low
  if (analysis.confidence === 0 || isGenericResponse || analysis.confidence <= 50) {
    logger.info('🔍 DEDUPLICATION: Using enhanced fuzzy matching', {
      reason: analysis.confidence === 0 ? 'No text indicators found' : 
              isGenericResponse ? 'Generic response detected' : 
              'Low confidence text analysis',
      originalConfidence: analysis.confidence
    });
    
    const nameSimilarityResult = calculateNameSimilarityWithDetails(newContact, existingContacts);
    
    return {
      hasDuplicates: nameSimilarityResult.confidence > 60,
      confidence: nameSimilarityResult.confidence,
      possibleDuplicates: nameSimilarityResult.matches,
      reasoning: nameSimilarityResult.reasoning
    };
  }
  
  // Create duplicate entries if confidence is high
  const possibleDuplicates = analysis.hasDuplicates 
    ? createPossibleDuplicates(existingContacts, analysis.confidence)
    : [];
  
  return {
    hasDuplicates: analysis.hasDuplicates,
    confidence: analysis.confidence,
    possibleDuplicates: possibleDuplicates,
    reasoning: formatTextAnalysisReasoning(responseStr, analysis.confidence)
  };
}

/**
 * Analyze text response for duplicate indicators
 */
function analyzeTextForDuplicates(response: string): { hasDuplicates: boolean; confidence: number } {
  const duplicateIndicators = [
    'duplicate', 'same person', 'likely the same', 'appears to be', 'match',
    'similar', 'identical', 'equivalent', 'same contact', 'already exists'
  ];
  
  const noDuplicateIndicators = [
    'no duplicates', 'not a duplicate', 'different person', 'unique', 
    'not the same', 'distinct', 'separate', 'new contact', 'no matches'
  ];
  
  const hasDuplicateMatch = duplicateIndicators.some(indicator => response.includes(indicator));
  const hasNoDuplicateMatch = noDuplicateIndicators.some(indicator => response.includes(indicator));
  
  if (hasDuplicateMatch && !hasNoDuplicateMatch) {
    return { hasDuplicates: true, confidence: 75 };
  } else if (!hasDuplicateMatch && hasNoDuplicateMatch) {
    return { hasDuplicates: false, confidence: 0 };
  } else if (hasDuplicateMatch && hasNoDuplicateMatch) {
    return { hasDuplicates: true, confidence: 50 };
  }
  
  return { hasDuplicates: false, confidence: 0 };
}

/**
 * Calculate confidence based on name similarity using fuzzy matching (legacy wrapper)
 */
function calculateNameSimilarityConfidence(
  newContact: UnifiedContactFormData, 
  existingContacts: Contact[]
): number {
  // Use the detailed function but only return the confidence
  const result = calculateNameSimilarityWithDetails(newContact, existingContacts);
  return result.confidence;
}

/**
 * Calculate name similarity with detailed results including specific matches
 */
function calculateNameSimilarityWithDetails(
  newContact: UnifiedContactFormData, 
  existingContacts: Contact[]
): { confidence: number; matches: DuplicateContact[]; reasoning: string } {
  const firstName = newContact.firstName?.toLowerCase() || '';
  const lastName = newContact.lastName?.toLowerCase() || '';
  
  if (!firstName && !lastName) {
    return { confidence: 0, matches: [], reasoning: 'No name provided for comparison' };
  }
  
  let highestConfidence = 0;
  const matches: DuplicateContact[] = [];
  const confidenceDetails: string[] = [];
  
  for (const contact of existingContacts) {
    const existingFirst = contact.first_name?.toLowerCase() || '';
    const existingLast = contact.last_name?.toLowerCase() || '';
    
    // Calculate similarity for first name and last name
    const firstNameSimilarity = calculateStringSimilarity(firstName, existingFirst);
    const lastNameSimilarity = calculateStringSimilarity(lastName, existingLast);
    
    // Weighted average (last name is more important for matching)
    const overallSimilarity = (firstNameSimilarity * 0.4) + (lastNameSimilarity * 0.6);
    
    // Convert to confidence percentage
    const confidence = Math.round(overallSimilarity * 100);
    
    // Log detailed comparison for debugging
    logger.debug('🔍 DEDUPLICATION: Name similarity comparison', {
      newContact: { firstName, lastName },
      existingContact: { firstName: existingFirst, lastName: existingLast },
      firstNameSimilarity: Math.round(firstNameSimilarity * 100),
      lastNameSimilarity: Math.round(lastNameSimilarity * 100),
      overallSimilarity: Math.round(overallSimilarity * 100),
      confidence
    });
    
    if (confidence > highestConfidence) {
      highestConfidence = confidence;
    }
    
    // Add to matches if confidence is above threshold
    if (confidence > 60) {
      const matchingFields: string[] = [];
      if (firstNameSimilarity > 0.8) matchingFields.push('firstName');
      if (lastNameSimilarity > 0.8) matchingFields.push('lastName');
      
      matches.push({
        id: contact.id.toString(),
        name: `${contact.first_name} ${contact.last_name}`.trim(),
        email: contact.email || contact.emails?.[0]?.email || '',
        phone: contact.phone || contact.phones?.[0]?.phone || '',
        company: contact.company || '',
        confidence: confidence,
        matchingFields: matchingFields
      });
      
      confidenceDetails.push(
        `Contact "${existingFirst} ${existingLast}": ${confidence}% similar (first: ${Math.round(firstNameSimilarity * 100)}%, last: ${Math.round(lastNameSimilarity * 100)}%)`
      );
    }
  }
  
  const reasoning = confidenceDetails.length > 0
    ? `Fuzzy name matching found potential duplicates: ${confidenceDetails.join('; ')}`
    : `Name similarity analysis found no close matches. Highest similarity: ${highestConfidence}%`;
  
  return {
    confidence: highestConfidence,
    matches: matches,
    reasoning: reasoning
  };
}

/**
 * Calculate string similarity using Levenshtein distance and additional heuristics
 */
function calculateStringSimilarity(str1: string, str2: string): number {
  if (!str1 || !str2) return 0;
  if (str1 === str2) return 1;
  
  // Levenshtein distance similarity
  const levenshteinSimilarity = 1 - (levenshteinDistance(str1, str2) / Math.max(str1.length, str2.length));
  
  // Check for substring matches (handles cases like "fed" vs "federer")
  const substringBonus = (str1.includes(str2) || str2.includes(str1)) ? 0.1 : 0;
  
  // Check for common prefix/suffix (handles typos at the end like "fedrer" vs "federer")
  const prefixSimilarity = calculatePrefixSimilarity(str1, str2);
  const suffixSimilarity = calculateSuffixSimilarity(str1, str2);
  
  // Combine all factors
  return Math.min(1, levenshteinSimilarity + substringBonus + (prefixSimilarity * 0.1) + (suffixSimilarity * 0.1));
}

/**
 * Calculate Levenshtein distance between two strings
 */
function levenshteinDistance(str1: string, str2: string): number {
  const matrix = Array(str2.length + 1).fill(null).map(() => Array(str1.length + 1).fill(null));
  
  for (let i = 0; i <= str1.length; i += 1) {
    matrix[0][i] = i;
  }
  
  for (let j = 0; j <= str2.length; j += 1) {
    matrix[j][0] = j;
  }
  
  for (let j = 1; j <= str2.length; j += 1) {
    for (let i = 1; i <= str1.length; i += 1) {
      const indicator = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[j][i] = Math.min(
        matrix[j][i - 1] + 1, // deletion
        matrix[j - 1][i] + 1, // insertion
        matrix[j - 1][i - 1] + indicator // substitution
      );
    }
  }
  
  return matrix[str2.length][str1.length];
}

/**
 * Calculate prefix similarity between two strings
 */
function calculatePrefixSimilarity(str1: string, str2: string): number {
  let commonPrefix = 0;
  const minLength = Math.min(str1.length, str2.length);
  
  for (let i = 0; i < minLength; i++) {
    if (str1[i] === str2[i]) {
      commonPrefix++;
    } else {
      break;
    }
  }
  
  return commonPrefix / Math.max(str1.length, str2.length);
}

/**
 * Calculate suffix similarity between two strings
 */
function calculateSuffixSimilarity(str1: string, str2: string): number {
  let commonSuffix = 0;
  const minLength = Math.min(str1.length, str2.length);
  
  for (let i = 1; i <= minLength; i++) {
    if (str1[str1.length - i] === str2[str2.length - i]) {
      commonSuffix++;
    } else {
      break;
    }
  }
  
  return commonSuffix / Math.max(str1.length, str2.length);
}

/**
 * Create possible duplicate entries
 */
function createPossibleDuplicates(
  existingContacts: Contact[], 
  confidence: number
): DuplicateContact[] {
  // Limit to first 3 contacts for performance
  return existingContacts.slice(0, 3).map(contact => ({
    id: contact.id.toString(),
    name: `${contact.first_name} ${contact.last_name}`.trim(),
    email: contact.email || contact.emails?.[0]?.email || '',
    phone: contact.phone || contact.phones?.[0]?.phone || '',
    company: contact.company || '',
    confidence: confidence,
    matchingFields: ['name'], // Basic assumption

  }));
}

/**
 * Format text analysis reasoning
 */
function formatTextAnalysisReasoning(responseStr: string, confidence: number): string {
  const preview = responseStr.substring(0, 200);
  const suffix = responseStr.length > 200 ? '...' : '';
  return `Text-based analysis (confidence: ${confidence}%): ${preview}${suffix}`;
}