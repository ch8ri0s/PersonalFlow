// SPDX-License-Identifier: EUPL-1.2
/**
 * Common / shared validation schemas used across multiple domains.
 */
import * as path from 'node:path';
import { z } from 'zod';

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

export const emailSchema = z.string().email();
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
