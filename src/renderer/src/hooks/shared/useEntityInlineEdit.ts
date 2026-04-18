// SPDX-License-Identifier: EUPL-1.2
/**
 * useEntityInlineEdit Hook
 * Generic entity-agnostic inline editing hook.
 *
 * Features:
 * - Optimistic updates with automatic rollback on failure
 * - Toast notifications for save confirmation
 * - Undo support within configurable time window
 * - Field-level validation
 * - camelCase to snake_case transformation at IPC boundary
 * - XSS sanitization
 */

import React, { useCallback, useRef } from 'react';
import { useToast } from '../app/useToast';
import { logger } from '../../utils/logger';
import { entityDirectClient } from '../../ipc/clients';

/**
 * Field change entry for undo stack
 */
interface FieldChange {
  fieldName: string;
  oldValue: unknown;
  newValue: unknown;
  timestamp: number;
  entityId: string;
}

/**
 * Options for the useEntityInlineEdit hook
 */
export interface UseEntityInlineEditOptions<T extends { id: string }> {
  /** Current entity data */
  entity: T | null;
  /** State setter to update entity in parent component */
  setEntity: React.Dispatch<React.SetStateAction<T | null>>;
  /** Fields that must not be empty */
  requiredFields?: string[];
  /** Per-field validators returning error message or null */
  fieldValidators?: Record<string, (value: unknown) => string | null>;
  /** Entity type name for log messages */
  entityTypeName?: string;
  /** Optional callback when save completes successfully */
  onSaveSuccess?: (fieldName: string, newValue: unknown) => void;
  /** Optional callback when save fails */
  onSaveError?: (fieldName: string, error: Error) => void;
}

/**
 * Return type for the useEntityInlineEdit hook
 */
export interface UseEntityInlineEditReturn {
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
export function sanitizeValue(value: unknown): unknown {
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
 * Transform camelCase key to snake_case for backend
 */
export function toSnakeCase(key: string): string {
  return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

/**
 * Validate field value before save
 */
export function validateFieldValue(
  fieldName: string,
  value: unknown,
  requiredFields: string[],
  fieldValidators: Record<string, (value: unknown) => string | null>
): string | null {
  // Required fields validation
  if (requiredFields.includes(fieldName)) {
    if (value === null || value === undefined || String(value).trim() === '') {
      return `${fieldName} is required`;
    }
  }

  // Custom field validators
  if (fieldValidators[fieldName] && value) {
    return fieldValidators[fieldName](value);
  }

  return null;
}

/**
 * useEntityInlineEdit Hook
 * Manages inline field editing for entity detail pages with optimistic updates.
 */
export function useEntityInlineEdit<T extends { id: string }>(
  options: UseEntityInlineEditOptions<T>
): UseEntityInlineEditReturn {
  const {
    entity,
    setEntity,
    requiredFields = [],
    fieldValidators = {},
    entityTypeName = 'Entity',
    onSaveSuccess,
    onSaveError,
  } = options;
  const toast = useToast();

  // Undo stack stored in ref to persist across renders without causing re-renders
  const undoStackRef = useRef<FieldChange[]>([]);

  const pushToUndoStack = useCallback((change: FieldChange) => {
    undoStackRef.current = [
      change,
      ...undoStackRef.current.slice(0, MAX_UNDO_STACK_SIZE - 1),
    ];
  }, []);

  const cleanupExpiredChanges = useCallback(() => {
    const now = Date.now();
    undoStackRef.current = undoStackRef.current.filter(
      (change) => now - change.timestamp < UNDO_WINDOW_MS
    );
  }, []);

  const updateField = useCallback(
    async (fieldName: string, newValue: unknown): Promise<void> => {
      if (!entity) {
        throw new Error(`No ${entityTypeName.toLowerCase()} loaded`);
      }

      // Sanitize value to prevent XSS
      const sanitizedValue = sanitizeValue(newValue);

      // Validate before save
      const validationError = validateFieldValue(
        fieldName,
        sanitizedValue,
        requiredFields,
        fieldValidators
      );
      if (validationError) {
        throw new Error(validationError);
      }

      // Get old value for rollback
      const oldValue = (entity as Record<string, unknown>)[fieldName];

      // Skip if value unchanged
      if (oldValue === sanitizedValue) {
        return;
      }

      // Optimistic update
      setEntity((prev) => {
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

        const response = await entityDirectClient.update({
          id: entity.id,
          updates,
        });

        if (!response.success) {
          throw new Error(response.error || 'Failed to save');
        }

        pushToUndoStack({
          fieldName,
          oldValue,
          newValue: sanitizedValue,
          timestamp: Date.now(),
          entityId: entity.id,
        });

        toast.success('Saved', {
          duration: 2000,
          description: 'Press \u2318Z to undo',
        });

        logger.info(`${entityTypeName} field updated`, {
          entityId: entity.id,
          field: fieldName,
        });

        onSaveSuccess?.(fieldName, sanitizedValue);
      } catch (error) {
        // Rollback on failure
        setEntity((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            [fieldName]: oldValue,
          };
        });

        const errorMessage =
          error instanceof Error ? error.message : 'Failed to save';

        logger.error(`${entityTypeName} field update failed`, {
          entityId: entity.id,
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
    [
      entity,
      setEntity,
      toast,
      pushToUndoStack,
      requiredFields,
      fieldValidators,
      entityTypeName,
      onSaveSuccess,
      onSaveError,
    ]
  );

  const canUndo = useCallback((): boolean => {
    cleanupExpiredChanges();
    return undoStackRef.current.length > 0;
  }, [cleanupExpiredChanges]);

  const getLastChange = useCallback((): FieldChange | null => {
    cleanupExpiredChanges();
    return undoStackRef.current[0] || null;
  }, [cleanupExpiredChanges]);

  const undo = useCallback(async (): Promise<boolean> => {
    cleanupExpiredChanges();

    const lastChange = undoStackRef.current[0];
    if (!lastChange) {
      return false;
    }

    // Verify we're still on the same entity
    if (!entity || entity.id !== lastChange.entityId) {
      undoStackRef.current = [];
      return false;
    }

    // Remove from stack before attempting undo
    undoStackRef.current = undoStackRef.current.slice(1);

    // Optimistic UI update
    setEntity((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        [lastChange.fieldName]: lastChange.oldValue,
      };
    });

    try {
      const snakeCaseField = toSnakeCase(lastChange.fieldName);
      const updates = { [snakeCaseField]: lastChange.oldValue };

      const response = await entityDirectClient.update({
        id: lastChange.entityId,
        updates,
      });

      if (!response.success) {
        throw new Error(response.error || 'Failed to undo');
      }

      toast.info('Undone', { duration: 2000 });

      logger.info(`${entityTypeName} field undone`, {
        entityId: lastChange.entityId,
        field: lastChange.fieldName,
      });

      return true;
    } catch (error) {
      // Rollback the undo (restore to new value)
      setEntity((prev) => {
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

      logger.error(`${entityTypeName} field undo failed`, {
        entityId: lastChange.entityId,
        field: lastChange.fieldName,
        error: errorMessage,
      });

      return false;
    }
  }, [entity, setEntity, toast, cleanupExpiredChanges, entityTypeName]);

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

export default useEntityInlineEdit;
