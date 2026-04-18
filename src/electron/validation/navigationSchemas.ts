// SPDX-License-Identifier: EUPL-1.2
/**
 * Navigation and bookmark operation validation schemas.
 */
import { z } from 'zod';
import { uuidSchema } from './commonSchemas';

// ===== NAVIGATION OPERATION SCHEMAS (Story 3.8) =====
export const navigationTrackVisitSchema = z.object({
  entity_id: uuidSchema,
  entity_type: z.enum(['Contact', 'Company']),
  entity_name: z.string().max(500).optional(),
});

export const navigationGetRecentSchema = z
  .object({
    limit: z.number().int().positive().max(100).optional(),
    entity_type: z.enum(['Contact', 'Company']).optional(),
  })
  .optional();

export const navigationGetFrequentSchema = z
  .object({
    limit: z.number().int().positive().max(50).optional(),
    entity_type: z.enum(['Contact', 'Company']).optional(),
  })
  .optional();

export const navigationClearHistorySchema = z.object({}).optional();

export const navigationRemoveEntrySchema = z.object({
  entity_id: uuidSchema,
});

// ===== BOOKMARK OPERATION SCHEMAS (Story 3-9) =====
export const bookmarkSavePathSchema = z.object({
  path: z.array(uuidSchema).min(2).max(20),
  name: z.string().max(200).optional(),
  notes: z.string().max(2000).optional(),
});

export const bookmarkGetPathsSchema = z.object({}).optional();

export const bookmarkGetPathSchema = z.object({
  path_id: uuidSchema,
});

export const bookmarkDeletePathSchema = z.object({
  path_id: uuidSchema,
});

export const bookmarkValidatePathSchema = z.object({
  path_id: uuidSchema,
});

export const bookmarkUpdatePathSchema = z.object({
  path_id: uuidSchema,
  name: z.string().max(200).optional(),
  notes: z.string().max(2000).optional(),
});

export const navigationSchemas = {
  trackVisit: navigationTrackVisitSchema,
  getRecent: navigationGetRecentSchema,
  getFrequent: navigationGetFrequentSchema,
  clearHistory: navigationClearHistorySchema,
  removeEntry: navigationRemoveEntrySchema,
};

export const bookmarkSchemas = {
  savePath: bookmarkSavePathSchema,
  getPaths: bookmarkGetPathsSchema,
  getPath: bookmarkGetPathSchema,
  deletePath: bookmarkDeletePathSchema,
  validatePath: bookmarkValidatePathSchema,
  updatePath: bookmarkUpdatePathSchema,
};
