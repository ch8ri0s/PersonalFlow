// SPDX-License-Identifier: EUPL-1.2
import { useCallback } from 'react';
import type {
  UseContactNameParsingReturn,
  GmailContactSuggestion,
} from '../types/contactIntelligenceTypes';

/**
 * Custom hook for parsing contact names from various sources
 * Handles name extraction from emails, Gmail suggestions, and formatted strings
 */
export const useContactNameParsing = (): UseContactNameParsingReturn => {
  /**
   * Parse a full name into first and last name components
   */
  const parseContactName = useCallback(
    (name: string): { firstName: string; lastName: string } => {
      if (!name || typeof name !== 'string') {
        return { firstName: '', lastName: '' };
      }

      // Clean the name - remove extra whitespace and special characters
      const cleanName = name
        .trim()
        .replace(/[<>]/g, '') // Remove angle brackets
        .replace(/["']/g, '') // Remove quotes
        .replace(/\s+/g, ' '); // Normalize whitespace

      if (!cleanName) {
        return { firstName: '', lastName: '' };
      }

      // Handle single name
      const nameParts = cleanName.split(' ').filter((part) => part.length > 0);

      if (nameParts.length === 0) {
        return { firstName: '', lastName: '' };
      }

      if (nameParts.length === 1) {
        return { firstName: nameParts[0], lastName: '' };
      }

      // Handle multiple parts - first and last, everything else in between ignored for simplicity
      if (nameParts.length === 2) {
        return {
          firstName: nameParts[0],
          lastName: nameParts[1],
        };
      }

      // For names with 3+ parts, take first as firstName and last as lastName
      // This handles cases like "John Michael Smith" -> "John" + "Smith"
      return {
        firstName: nameParts[0],
        lastName: nameParts[nameParts.length - 1],
      };
    },
    []
  );

  /**
   * Parse contact name from email address
   * Handles formats like "john.doe@company.com" or "John Doe <john@company.com>"
   */
  const parseFromEmail = useCallback(
    (email: string): { firstName: string; lastName: string; name: string } => {
      if (!email || typeof email !== 'string') {
        return { firstName: '', lastName: '', name: '' };
      }

      // Check if email contains a display name in format "Name <email@domain.com>"
      const displayNameMatch = email.match(/^(.+?)\s*<(.+?)>$/);
      if (displayNameMatch) {
        const displayName = displayNameMatch[1].trim();
        const { firstName, lastName } = parseContactName(displayName);
        return { firstName, lastName, name: displayName };
      }

      // Extract name from email address itself
      const emailMatch = email.match(/^([^@]+)@/);
      if (!emailMatch) {
        return { firstName: '', lastName: '', name: '' };
      }

      const localPart = emailMatch[1];

      // Handle common email patterns
      let nameFromEmail = localPart
        .replace(/[._-]/g, ' ') // Replace separators with spaces
        .replace(/\d+/g, '') // Remove numbers
        .trim();

      // Capitalize words
      nameFromEmail = nameFromEmail
        .split(' ')
        .map(
          (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
        )
        .join(' ');

      const { firstName, lastName } = parseContactName(nameFromEmail);

      return {
        firstName,
        lastName,
        name: nameFromEmail || localPart,
      };
    },
    [parseContactName]
  );

  /**
   * Parse contact name from Gmail suggestion
   * Uses suggested names if available, falls back to email parsing
   */
  const parseFromGmailSuggestion = useCallback(
    (
      suggestion: GmailContactSuggestion
    ): { firstName: string; lastName: string; name: string } => {
      if (!suggestion) {
        return { firstName: '', lastName: '', name: '' };
      }

      // Try suggested first/last names from additional data
      if (
        suggestion.additionalData?.suggestedFirstName ||
        suggestion.additionalData?.suggestedLastName
      ) {
        const firstName = suggestion.additionalData.suggestedFirstName || '';
        const lastName = suggestion.additionalData.suggestedLastName || '';
        const name = `${firstName} ${lastName}`.trim();

        return { firstName, lastName, name: name || suggestion.name };
      }

      // Use the suggestion name if available
      if (suggestion.name) {
        const { firstName, lastName } = parseContactName(suggestion.name);
        return { firstName, lastName, name: suggestion.name };
      }

      // Fall back to parsing from email
      if (suggestion.email) {
        return parseFromEmail(suggestion.email);
      }

      return { firstName: '', lastName: '', name: '' };
    },
    [parseContactName, parseFromEmail]
  );

  /**
   * Clean and format a name for display
   */
  const formatNameForDisplay = useCallback(
    (firstName: string, lastName: string): string => {
      const cleanFirst = (firstName || '').trim();
      const cleanLast = (lastName || '').trim();

      if (!cleanFirst && !cleanLast) {
        return '';
      }

      if (!cleanFirst) {
        return cleanLast;
      }

      if (!cleanLast) {
        return cleanFirst;
      }

      return `${cleanFirst} ${cleanLast}`;
    },
    []
  );

  /**
   * Extract initials from a name
   */
  const getInitials = useCallback(
    (firstName: string, lastName: string): string => {
      const firstInitial = (firstName || '').charAt(0).toUpperCase();
      const lastInitial = (lastName || '').charAt(0).toUpperCase();

      return `${firstInitial}${lastInitial}`.trim();
    },
    []
  );

  /**
   * Validate if a name looks reasonable (not just email or weird characters)
   */
  const isValidName = useCallback((name: string): boolean => {
    if (!name || typeof name !== 'string') {
      return false;
    }

    const cleanName = name.trim();

    // Too short
    if (cleanName.length < 2) {
      return false;
    }

    // Contains @ (likely an email)
    if (cleanName.includes('@')) {
      return false;
    }

    // Only numbers or special characters
    if (!/[a-zA-Z]/.test(cleanName)) {
      return false;
    }

    // Too many special characters
    const specialCharCount = (cleanName.match(/[^a-zA-Z\s'-]/g) || []).length;
    if (specialCharCount > cleanName.length * 0.3) {
      return false;
    }

    return true;
  }, []);

  /**
   * Parse name from various input formats
   */
  const parseFromAnyFormat = useCallback(
    (input: string): { firstName: string; lastName: string; name: string } => {
      if (!input) {
        return { firstName: '', lastName: '', name: '' };
      }

      // Check if it looks like an email
      if (input.includes('@')) {
        return parseFromEmail(input);
      }

      // Otherwise treat as a regular name
      const { firstName, lastName } = parseContactName(input);
      const name = formatNameForDisplay(firstName, lastName);

      return { firstName, lastName, name };
    },
    [parseContactName, parseFromEmail, formatNameForDisplay]
  );

  /**
   * Get name suggestions based on email and existing data
   */
  const getNameSuggestions = useCallback(
    (email: string, existingName?: string): string[] => {
      const suggestions: string[] = [];

      // Add existing name if valid
      if (existingName && isValidName(existingName)) {
        suggestions.push(existingName);
      }

      // Add name parsed from email
      if (email) {
        const { name } = parseFromEmail(email);
        if (name && isValidName(name) && !suggestions.includes(name)) {
          suggestions.push(name);
        }
      }

      return suggestions;
    },
    [parseFromEmail, isValidName]
  );

  /**
   * Compare two names for similarity
   */
  const compareNames = useCallback((name1: string, name2: string): number => {
    if (!name1 || !name2) {
      return 0;
    }

    const clean1 = name1.toLowerCase().replace(/[^a-z]/g, '');
    const clean2 = name2.toLowerCase().replace(/[^a-z]/g, '');

    if (clean1 === clean2) {
      return 1;
    }

    // Simple Levenshtein distance calculation
    const matrix = Array(clean2.length + 1)
      .fill(null)
      .map(() => Array(clean1.length + 1).fill(null));

    for (let i = 0; i <= clean1.length; i++) {
      matrix[0][i] = i;
    }

    for (let j = 0; j <= clean2.length; j++) {
      matrix[j][0] = j;
    }

    for (let j = 1; j <= clean2.length; j++) {
      for (let i = 1; i <= clean1.length; i++) {
        const cost = clean1[i - 1] === clean2[j - 1] ? 0 : 1;
        matrix[j][i] = Math.min(
          matrix[j][i - 1] + 1,
          matrix[j - 1][i] + 1,
          matrix[j - 1][i - 1] + cost
        );
      }
    }

    const maxLength = Math.max(clean1.length, clean2.length);
    const distance = matrix[clean2.length][clean1.length];

    return 1 - distance / maxLength;
  }, []);

  return {
    parseContactName,
    parseFromEmail,
    parseFromGmailSuggestion,
    // Additional utility methods
    formatNameForDisplay,
    getInitials,
    isValidName,
    parseFromAnyFormat,
    getNameSuggestions,
    compareNames,
  };
};
