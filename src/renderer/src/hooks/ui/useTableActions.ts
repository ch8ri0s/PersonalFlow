// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { logger } from '../../utils/logger';

/**
 * Base interface for entity types that can be used with table actions
 */
export interface TableEntity {
  id: string;
  [key: string]: unknown;
}

/**
 * Generic update response interface
 */
export interface UpdateResponse {
  success: boolean;
  error?: string;
}

/**
 * Props for useTableActions hook
 */
export interface UseTableActionsProps<T extends TableEntity> {
  /** Callback to update an entity */
  onUpdate?: (id: string, data: Partial<T>) => Promise<UpdateResponse>;
  /** Callback to delete an entity */
  onDelete?: (id: string) => Promise<void>;
  /** Optional callback to enhance an entity with AI */
  onEnhance?: (id: string) => void;
  /** Entity type name for logging (e.g., 'contact', 'company') */
  entityType?: string;
  /** Custom field transformation before update (e.g., for nested fields like emails/phones) */
  transformField?: (
    id: string,
    field: string,
    value: string
  ) => Partial<T> | null;
}

/**
 * Return type for useTableActions hook
 */
export interface UseTableActionsReturn<T extends TableEntity> {
  // Update actions
  updateField: (id: string, field: string, value: string) => Promise<void>;

  // Delete actions
  initiateDelete: (entity: T) => void;
  confirmDelete: (entity: T) => Promise<void>;

  // Enhancement actions (optional)
  enhance: (id: string) => void;

  // Bulk actions
  deleteBulk: (ids: string[]) => Promise<void>;

  // State
  isUpdating: Record<string, boolean>;
  updateErrors: Record<string, string>;
  deleteModalEntity: T | null;
  setDeleteModalEntity: (entity: T | null) => void;
}

/**
 * Generic hook for table CRUD actions (update, delete, bulk operations)
 *
 * This hook provides reusable table action logic that can be used by
 * ContactTable, CompaniesTable, and any other entity tables.
 *
 * @example
 * ```tsx
 * const { updateField, initiateDelete, deleteBulk } = useTableActions<Company>({
 *   onUpdate: async (id, data) => updateCompany(id, data),
 *   onDelete: async (id) => deleteCompany(id),
 *   entityType: 'company',
 * });
 * ```
 */
export const useTableActions = <T extends TableEntity>({
  onUpdate,
  onDelete,
  onEnhance,
  entityType = 'entity',
  transformField,
}: UseTableActionsProps<T>): UseTableActionsReturn<T> => {
  const [isUpdating, setIsUpdating] = useState<Record<string, boolean>>({});
  const [updateErrors, setUpdateErrors] = useState<Record<string, string>>({});
  const [deleteModalEntity, setDeleteModalEntity] = useState<T | null>(null);

  // Update an entity field
  const updateField = useCallback(
    async (id: string, field: string, value: string) => {
      if (!onUpdate) {
        logger.warn(`onUpdate not provided for ${entityType}`);
        return;
      }

      // Reject empty or whitespace-only values
      if (!value || value.trim() === '') {
        throw new Error('Value cannot be empty');
      }

      const updateKey = `${id}-${field}`;
      setIsUpdating((prev) => ({ ...prev, [updateKey]: true }));
      setUpdateErrors((prev) => {
        const next = { ...prev };
        delete next[updateKey];
        return next;
      });

      try {
        // Use custom transformation if provided, otherwise default to simple field update
        let updateData: Partial<T>;
        if (transformField) {
          const transformed = transformField(id, field, value);
          if (transformed === null) {
            // Custom transformer rejected the update
            throw new Error(`Invalid field transformation for ${field}`);
          }
          updateData = transformed;
        } else {
          updateData = { [field]: value } as Partial<T>;
        }

        const response = await onUpdate(id, updateData);

        if (!response.success) {
          throw new Error(response.error || `Failed to update ${entityType}`);
        }

        logger.debug(`${entityType} field updated successfully`, {
          id,
          field,
          value,
        });
      } catch (error) {
        logger.error(`Failed to update ${entityType} field`, {
          id,
          field,
          value,
          error,
        });
        setUpdateErrors((prev) => ({
          ...prev,
          [updateKey]: error instanceof Error ? error.message : 'Update failed',
        }));
        throw error;
      } finally {
        setIsUpdating((prev) => {
          const next = { ...prev };
          delete next[updateKey];
          return next;
        });
      }
    },
    [onUpdate, entityType, transformField]
  );

  // Initiate delete (shows confirmation modal)
  const initiateDelete = useCallback((entity: T) => {
    setDeleteModalEntity(entity);
  }, []);

  // Confirm and execute deletion
  const confirmDelete = useCallback(
    async (entity: T) => {
      if (!onDelete) {
        logger.warn(`onDelete not provided for ${entityType}`);
        return;
      }

      try {
        await onDelete(entity.id);
        logger.debug(`${entityType} deleted successfully`, { id: entity.id });
        setDeleteModalEntity(null);
      } catch (error) {
        logger.error(`Failed to delete ${entityType}`, {
          id: entity.id,
          error,
        });
        throw error;
      }
    },
    [onDelete, entityType]
  );

  // Enhance an entity with AI
  const enhance = useCallback(
    (id: string) => {
      if (!onEnhance) {
        logger.warn(`onEnhance not provided for ${entityType}`);
        return;
      }

      logger.debug(`Enhancing ${entityType}`, { id });
      onEnhance(id);
    },
    [onEnhance, entityType]
  );

  // Delete multiple entities
  const deleteBulk = useCallback(
    async (ids: string[]) => {
      if (!onDelete) {
        logger.warn(`onDelete not provided for ${entityType}`);
        return;
      }

      logger.debug(`Deleting multiple ${entityType}s`, { count: ids.length });

      const errors: string[] = [];
      for (const id of ids) {
        try {
          await onDelete(id);
        } catch (error) {
          logger.error(`Failed to delete ${entityType} in bulk operation`, {
            id,
            error,
          });
          errors.push(id);
        }
      }

      if (errors.length > 0) {
        throw new Error(`Failed to delete ${errors.length} ${entityType}(s)`);
      }

      logger.debug('Bulk deletion completed', {
        total: ids.length,
        failed: errors.length,
      });
    },
    [onDelete, entityType]
  );

  return {
    // Update actions
    updateField,

    // Delete actions
    initiateDelete,
    confirmDelete,

    // Enhancement actions
    enhance,

    // Bulk actions
    deleteBulk,

    // State
    isUpdating,
    updateErrors,
    deleteModalEntity,
    setDeleteModalEntity,
  };
};
