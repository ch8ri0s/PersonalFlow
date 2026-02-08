/**
 * useContactInlineEdit Hook
 * Provides field-level inline editing for contact detail pages.
 *
 * Features:
 * - Optimistic updates with automatic rollback on failure
 * - Toast notifications for save confirmation
 * - Undo support within 30-second window
 * - Field-level validation
 * - camelCase to snake_case transformation at IPC boundary
 */

import React, { useCallback, useRef } from 'react';
import { useToast } from '../app/useToast';
import type { Contact } from '../../types/contacts';
import { logger } from '../../utils/logger';

/**
 * Field change entry for undo stack
 */
interface FieldChange {
  fieldName: string;
  oldValue: unknown;
  newValue: unknown;
  timestamp: number;
  contactId: string;
}

/**
 * Options for the useContactInlineEdit hook
 */
export interface UseContactInlineEditOptions {
  /** Current contact data */
  contact: Contact | null;
  /** State setter to update contact in parent component */
  setContact: React.Dispatch<React.SetStateAction<Contact | null>>;
  /** Optional callback when save completes successfully */
  onSaveSuccess?: (fieldName: string, newValue: unknown) => void;
  /** Optional callback when save fails */
  onSaveError?: (fieldName: string, error: Error) => void;
}

/**
 * Return type for the useContactInlineEdit hook
 */
export interface UseContactInlineEditReturn {
  /** Update a single field value */
  updateField: (fieldName: string, newValue: unknown) => Promise<void>;
  /** Undo the most recent change (within 30 seconds) */
  undo: () => Promise<boolean>;
  /** Check if undo is available */
  canUndo: () => boolean;
  /** Get the last change for potential undo */
  getLastChange: () => FieldChange | null;
  /** Clear the undo stack */
  clearUndoStack: () => void;
}

// Maximum undo stack size to prevent memory issues
const MAX_UNDO_STACK_SIZE = 10;

// Undo window in milliseconds (30 seconds)
const UNDO_WINDOW_MS = 30_000;

/**
 * Sanitize string value to prevent XSS attacks.
 * Removes script tags, dangerous HTML event handlers, and potentially malicious URLs.
 */
function sanitizeValue(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  // Remove script tags and their content
  let sanitized = value.replace(
    /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
    ''
  );

  // Remove event handlers (onclick, onerror, onload, etc.)
  sanitized = sanitized.replace(/\s*on\w+\s*=\s*["'][^"']*["']/gi, '');

  // Remove javascript: protocol URLs
  sanitized = sanitized.replace(/javascript:/gi, '');

  // Remove data: URLs that could contain scripts (text/html, image/svg+xml)
  sanitized = sanitized.replace(/data:\s*text\/html/gi, '');
  sanitized = sanitized.replace(/data:\s*image\/svg\+xml/gi, '');

  // Remove vbscript: protocol (IE legacy attack vector)
  sanitized = sanitized.replace(/vbscript:/gi, '');

  // Remove expression() CSS (IE attack vector)
  sanitized = sanitized.replace(/expression\s*\(/gi, '');

  return sanitized;
}

/**
 * Validate field value before save
 */
function validateFieldValue(fieldName: string, value: unknown): string | null {
  // Required fields validation
  const requiredFields = ['firstName'];
  if (requiredFields.includes(fieldName)) {
    if (value === null || value === undefined || String(value).trim() === '') {
      return `${fieldName} is required`;
    }
  }

  // Field-specific validation
  if (fieldName === 'email' && value) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(String(value))) {
      return 'Invalid email format';
    }
  }

  return null;
}

/**
 * Transform camelCase key to snake_case for backend
 */
function toSnakeCase(key: string): string {
  return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

/**
 * useContactInlineEdit Hook
 * Manages inline field editing for contact detail pages with optimistic updates.
 *
 * @example
 * ```tsx
 * const { updateField, undo, canUndo } = useContactInlineEdit({
 *   contact,
 *   setContact,
 *   onSaveSuccess: (field) => console.log(`${field} saved`),
 * });
 *
 * // In InlineEditField onSave
 * await updateField('bio', newBioValue);
 *
 * // For undo functionality
 * if (canUndo()) {
 *   await undo();
 * }
 * ```
 */
export function useContactInlineEdit(
  options: UseContactInlineEditOptions
): UseContactInlineEditReturn {
  const { contact, setContact, onSaveSuccess, onSaveError } = options;
  const toast = useToast();

  // Undo stack stored in ref to persist across renders without causing re-renders
  const undoStackRef = useRef<FieldChange[]>([]);

  /**
   * Add a change to the undo stack
   */
  const pushToUndoStack = useCallback((change: FieldChange) => {
    undoStackRef.current = [
      change,
      ...undoStackRef.current.slice(0, MAX_UNDO_STACK_SIZE - 1),
    ];
  }, []);

  /**
   * Remove expired entries from undo stack
   */
  const cleanupExpiredChanges = useCallback(() => {
    const now = Date.now();
    undoStackRef.current = undoStackRef.current.filter(
      (change) => now - change.timestamp < UNDO_WINDOW_MS
    );
  }, []);

  /**
   * Update a single field value with optimistic update
   */
  const updateField = useCallback(
    async (fieldName: string, newValue: unknown): Promise<void> => {
      if (!contact) {
        throw new Error('No contact loaded');
      }

      // Sanitize value to prevent XSS
      const sanitizedValue = sanitizeValue(newValue);

      // Validate before save
      const validationError = validateFieldValue(fieldName, sanitizedValue);
      if (validationError) {
        throw new Error(validationError);
      }

      // Get old value for rollback
      const oldValue = contact[fieldName as keyof Contact];

      // Skip if value unchanged
      if (oldValue === sanitizedValue) {
        return;
      }

      // Optimistic update - update UI immediately with sanitized value
      setContact((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          [fieldName]: sanitizedValue,
        };
      });

      try {
        // Transform to snake_case for backend
        const snakeCaseField = toSnakeCase(fieldName);
        const updates = { [snakeCaseField]: sanitizedValue };

        // Call backend
        const response = await window.kg.entity.update({
          id: contact.id,
          updates,
        });

        if (!response.success) {
          throw new Error(response.error || 'Failed to save');
        }

        // Push to undo stack for potential undo
        pushToUndoStack({
          fieldName,
          oldValue,
          newValue: sanitizedValue,
          timestamp: Date.now(),
          contactId: contact.id,
        });

        // Show success feedback
        toast.success('Saved', {
          duration: 2000,
          description: 'Press ⌘Z to undo',
        });

        logger.info('Contact field updated', {
          contactId: contact.id,
          field: fieldName,
        });

        onSaveSuccess?.(fieldName, sanitizedValue);
      } catch (error) {
        // Rollback on failure
        setContact((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            [fieldName]: oldValue,
          };
        });

        const errorMessage =
          error instanceof Error ? error.message : 'Failed to save';

        logger.error('Contact field update failed', {
          contactId: contact.id,
          field: fieldName,
          error: errorMessage,
        });

        onSaveError?.(
          fieldName,
          error instanceof Error ? error : new Error(errorMessage)
        );

        throw error;
      }
    },
    [contact, setContact, toast, pushToUndoStack, onSaveSuccess, onSaveError]
  );

  /**
   * Check if undo is available
   */
  const canUndo = useCallback((): boolean => {
    cleanupExpiredChanges();
    return undoStackRef.current.length > 0;
  }, [cleanupExpiredChanges]);

  /**
   * Get the last change for potential undo
   */
  const getLastChange = useCallback((): FieldChange | null => {
    cleanupExpiredChanges();
    return undoStackRef.current[0] || null;
  }, [cleanupExpiredChanges]);

  /**
   * Undo the most recent change
   */
  const undo = useCallback(async (): Promise<boolean> => {
    cleanupExpiredChanges();

    const lastChange = undoStackRef.current[0];
    if (!lastChange) {
      return false;
    }

    // Verify we're still on the same contact
    if (!contact || contact.id !== lastChange.contactId) {
      // Clear stack if navigated away
      undoStackRef.current = [];
      return false;
    }

    // Remove from stack before attempting undo
    undoStackRef.current = undoStackRef.current.slice(1);

    // Optimistic UI update
    setContact((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        [lastChange.fieldName]: lastChange.oldValue,
      };
    });

    try {
      // Transform to snake_case for backend
      const snakeCaseField = toSnakeCase(lastChange.fieldName);
      const updates = { [snakeCaseField]: lastChange.oldValue };

      const response = await window.kg.entity.update({
        id: lastChange.contactId,
        updates,
      });

      if (!response.success) {
        throw new Error(response.error || 'Failed to undo');
      }

      toast.info('Undone', { duration: 2000 });

      logger.info('Contact field undone', {
        contactId: lastChange.contactId,
        field: lastChange.fieldName,
      });

      return true;
    } catch (error) {
      // Rollback the undo (restore to new value)
      setContact((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          [lastChange.fieldName]: lastChange.newValue,
        };
      });

      // Put back on stack
      undoStackRef.current = [lastChange, ...undoStackRef.current];

      const errorMessage =
        error instanceof Error ? error.message : 'Failed to undo';

      toast.error('Undo failed', { description: errorMessage });

      logger.error('Contact field undo failed', {
        contactId: lastChange.contactId,
        field: lastChange.fieldName,
        error: errorMessage,
      });

      return false;
    }
  }, [contact, setContact, toast, cleanupExpiredChanges]);

  /**
   * Clear the undo stack (e.g., on navigation)
   */
  const clearUndoStack = useCallback(() => {
    undoStackRef.current = [];
  }, []);

  return {
    updateField,
    undo,
    canUndo,
    getLastChange,
    clearUndoStack,
  };
}

export default useContactInlineEdit;
