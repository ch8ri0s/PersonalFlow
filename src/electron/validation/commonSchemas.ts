// SPDX-License-Identifier: EUPL-1.2
/**
 * Common / shared validation schemas used across multiple domains.
 */
import * as path from 'node:path';
import { z } from 'zod';

import { Email, Url } from '../../shared/validation/field';

export const uuidSchema = z.string().uuid();

/**
 * Safe file path schema — blocks path traversal sequences.
 * Server-side handler should additionally verify the resolved path
 * is within the user's home directory using app.getPath('home').
 */
export const safeFilePathSchema = z
  .string()
  .min(1)
  .refine(
    (val) => {
      // Block null bytes and path traversal sequences.
      // Symlink resolution happens at the handler level via fs.realpathSync.
      if (val.includes('\0')) return false;
      return !val.includes('..') && path.isAbsolute(val);
    },
    { message: 'Invalid file path: path traversal is not allowed' }
  );

/**
 * Email validation schema — refines the canonical {@link Email} field so the
 * output type stays `string` for required fields. Consumers chain `.optional()`
 * to opt into `string | undefined` semantics; the per-call empty-input gate is
 * handled by the Field's check() function for non-Zod call sites.
 */
export const emailSchema = Email.zod.refine((v): v is string => v !== null, {
  message: 'Invalid email',
});

/**
 * URL validation schema — refines the canonical {@link Url} field. Same
 * required-vs-optional pattern as {@link emailSchema}; consumers chain
 * `.optional()` and/or `.or(z.literal(''))` for legacy empty-string semantics.
 */
export const urlSchema = Url.zod.refine((v): v is string => v !== null, {
  message: 'Invalid URL',
});

export const dateSchema = z.union([z.string().datetime(), z.date()]);

export const entityTypeSchema = z.enum([
  'User',
  'Contact',
  'Company',
  'Tag',
  'Email',
  'Phone',
  'SocialProfile',
  'Meeting',
  'Call',
  'Note',
  'Activity',
  'Setting',
  'Preference',
  'Consent',
  'Integration',
  'VideoConferencePlatform',
  'EmailProvider',
  'SyncState', // Apple Contacts sync state tracking
  'SyncConfig', // Integration sync configuration
  'AuditLog', // Audit trail entities (Story 6-4)
]);
