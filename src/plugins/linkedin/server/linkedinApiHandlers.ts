// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn API Handlers
 * Request handlers for LinkedIn Chrome extension API routes.
 * Extracted from linkedinApiServer.ts for file-size compliance.
 */

import { z } from 'zod';
import { logger } from '../../../utils/logger';
import {
  routeSingleCapture,
  mapSingleOutcomeToResponse,
  mapOutcomeToBatchRow,
  normalizeEmails,
  normalizePhones,
  type ReconcileCaptureFn,
} from './linkedinImportRouting';
import {
  diagnosticsSnapshotSchema,
  type PersistedDiagnosticsSnapshot,
} from '../diagnostics/captureDiagnosticsContract';

// Zod schemas for request validation
export const contactDataSchema = z.object({
  first_name: z.string().min(1, 'first_name is required'),
  last_name: z.string().min(1, 'last_name is required'),
  email: z.string().email().optional(),
  emails: z
    .array(
      z.union([
        z.string().email(),
        z.object({
          address: z.string().email(),
          type: z.string().optional(),
          is_primary: z.boolean().optional(),
        }),
      ])
    )
    .optional(),
  phone: z.string().optional(),
  phones: z
    .array(
      z.union([
        z.string(),
        z.object({
          number: z.string(),
          type: z.string().optional(),
          is_primary: z.boolean().optional(),
          country_code: z.string().optional(),
        }),
      ])
    )
    .optional(),
  job_title: z.string().optional(),
  company: z.string().optional(),
  linkedin_url: z.string().url().optional(),
  location: z.string().optional(),
  profile_photo_url: z.string().url().optional(),
  company_logo_url: z.string().url().optional(),
  notes: z.string().optional(),
  tags: z.array(z.string()).optional(),
  source: z.string().optional(),
  // Story 57.1 — capture provenance tag from the extension. Optional so
  // older extension builds (which don't send it) still validate.
  extraction_source: z.enum(['voyager', 'dom', 'manual-edit']).optional(),
});

// ---------------------------------------------------------------------------
// Story 57.2 — capture-diagnostics snapshot (extension → app PUSH)
//
// The snapshot's shape, storage key, and camelCase projection live in
// ../diagnostics/captureDiagnosticsContract so the IPC read path can share
// them without importing this HTTP body-parsing module.
// ---------------------------------------------------------------------------

/** Persists the latest snapshot. Injected by the plugin (settings service). */
export type SaveDiagnosticsFn = (
  snapshot: PersistedDiagnosticsSnapshot
) => Promise<void>;

/**
 * Diagnostics report handler — validates the pushed snapshot and persists
 * it with a server-stamped `received_at`.
 *
 * An invalid payload is rejected with 400 BEFORE anything is written, so a
 * previously stored snapshot is left completely intact.
 */
export async function handleDiagnosticsReport(
  body: any,
  saveDiagnostics?: SaveDiagnosticsFn | null
): Promise<{ status: number; body: any }> {
  const parsed = diagnosticsSnapshotSchema.safeParse(body);
  if (!parsed.success) {
    // A rejected push is otherwise completely silent: the extension swallows
    // every failure by design, so without this line a single malformed value
    // in chrome.storage.local would kill diagnostics forever with no trace on
    // either side.
    logger.warn('LinkedIn diagnostics push rejected as invalid', {
      details: parsed.error.flatten().fieldErrors,
    });
    return {
      status: 400,
      body: {
        success: false,
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      },
    };
  }

  if (!saveDiagnostics) {
    return {
      status: 503,
      body: { success: false, error: 'Diagnostics sink not configured' },
    };
  }

  try {
    await saveDiagnostics({ ...parsed.data, received_at: Date.now() });
    return { status: 200, body: { success: true, data: { received: true } } };
  } catch (error) {
    logger.error('LinkedIn diagnostics report error', {
      error: (error as Error).message,
    });
    return {
      status: 500,
      body: { success: false, error: 'Failed to persist diagnostics' },
    };
  }
}

// Story 50.3: 'update_existing' explicitly routes a URL match to an update
// (as opposed to 'check', which short-circuits without persisting, and
// 'skip', which drops the capture entirely when a match exists).
const duplicateHandlingEnum = z.enum([
  'check',
  'skip',
  'create_anyway',
  'update_existing',
]);

export type DuplicateHandling = z.infer<typeof duplicateHandlingEnum>;

const contactImportSchema = z.object({
  contact_data: contactDataSchema,
  duplicate_handling: duplicateHandlingEnum.default('check'),
});

const batchImportSchema = z.object({
  contacts: z.array(contactDataSchema).min(1).max(100),
  duplicate_handling: duplicateHandlingEnum.default('skip'),
});

// Types for service callbacks
export type CreateContactFn = (options: any) => Promise<any>;
export type SearchByLinkedinUrlFn = (url: string) => Promise<any>;
export type SearchByNameFn = (
  firstName: string,
  lastName: string
) => Promise<any>;
export type UpdateContactFn = (contactId: string, options: any) => Promise<any>;

/**
 * Single contact import handler
 *
 * `reconcileCapture` (Story 50.5) is an OPTIONAL 5th param — deliberately
 * additive so the 4-arg call sites already covering AC1-AC10 (Story 50.3)
 * keep compiling and keep exercising the graceful blind-update fallback
 * (see `routeSingleCapture`) unchanged. Only the reconcile-specific tests
 * pass this argument.
 */
export async function handleContactImport(
  body: any,
  createContact: CreateContactFn,
  searchByLinkedinUrl: SearchByLinkedinUrlFn,
  updateContact: UpdateContactFn,
  reconcileCapture?: ReconcileCaptureFn | null
): Promise<{ status: number; body: any }> {
  const parsed = contactImportSchema.safeParse(body);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      },
    };
  }

  const { contact_data, duplicate_handling } = parsed.data;

  try {
    const outcome = await routeSingleCapture(contact_data, duplicate_handling, {
      createContact,
      searchByLinkedinUrl,
      updateContact,
      reconcileCapture,
    });
    return mapSingleOutcomeToResponse(outcome);
  } catch (error) {
    logger.error('LinkedIn contact import error', {
      error: (error as Error).message,
      stack: (error as Error).stack,
    });
    return {
      status: 500,
      body: { success: false, error: 'Internal server error' },
    };
  }
}

const BATCH_CHUNK_SIZE = 5;

/**
 * Batch contact import handler
 */
export async function handleBatchImport(
  body: any,
  createContact: CreateContactFn,
  searchByLinkedinUrl: SearchByLinkedinUrlFn,
  updateContact: UpdateContactFn,
  reconcileCapture?: ReconcileCaptureFn | null
): Promise<{ status: number; body: any }> {
  const parsed = batchImportSchema.safeParse(body);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      },
    };
  }

  const { contacts, duplicate_handling } = parsed.data;
  const results: Array<{ name: string; status: string; id?: string }> = [];
  let imported = 0;
  let skipped = 0;
  const duplicates: Array<{ name: string; match_reason: string }> = [];

  for (let i = 0; i < contacts.length; i += BATCH_CHUNK_SIZE) {
    const chunk = contacts.slice(i, i + BATCH_CHUNK_SIZE);
    const chunkResults = await Promise.allSettled(
      chunk.map(async (contact) => {
        const outcome = await routeSingleCapture(contact, duplicate_handling, {
          createContact,
          searchByLinkedinUrl,
          updateContact,
          reconcileCapture,
        });
        const name = `${contact.first_name} ${contact.last_name}`;
        return mapOutcomeToBatchRow(name, outcome);
      })
    );

    for (const settled of chunkResults) {
      if (settled.status === 'rejected') {
        results.push({ name: 'unknown', status: 'error' });
        skipped++;
        continue;
      }

      const item = settled.value;
      results.push({ name: item.name, status: item.status, id: item.id });

      // AC8: imported = created + updated + merged; skipped = everything
      // that did NOT persist (skipped_duplicate / checked / error).
      if (
        item.status === 'created' ||
        item.status === 'updated' ||
        item.status === 'merged'
      ) {
        imported++;
      } else {
        skipped++;
        if (item.match_reason) {
          duplicates.push({ name: item.name, match_reason: item.match_reason });
        }
      }
    }
  }

  return {
    status: 200,
    body: { success: true, data: { imported, skipped, duplicates, results } },
  };
}

/**
 * Duplicate check handler
 */
export async function handleDuplicateCheck(
  linkedinUrl: string,
  searchByLinkedinUrl: SearchByLinkedinUrlFn
): Promise<{ status: number; body: any }> {
  if (!linkedinUrl) {
    return {
      status: 400,
      body: { success: false, error: 'linkedin_url parameter is required' },
    };
  }

  try {
    const result = await searchByLinkedinUrl(linkedinUrl);
    if (result?.id) {
      return {
        status: 200,
        body: {
          exists: true,
          contact: {
            id: result.id,
            first_name: result.properties?.first_name,
            last_name: result.properties?.last_name,
            job_title: result.properties?.job_title,
            company: result.properties?.company,
            location: result.properties?.location,
            headline: result.properties?.headline,
            linkedin_url: result.properties?.linkedin_url,
          },
        },
      };
    }
    return { status: 200, body: { exists: false } };
  } catch (error) {
    logger.error('LinkedIn duplicate check error', {
      error: (error as Error).message,
      linkedinUrl,
    });
    return {
      status: 500,
      body: { success: false, error: 'Duplicate check failed' },
    };
  }
}

/**
 * Name lookup handler — find existing contact by first+last name
 */
export async function handleNameLookup(
  firstName: string,
  lastName: string,
  searchByName: SearchByNameFn
): Promise<{ status: number; body: any }> {
  if (!firstName || !lastName) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'first_name and last_name parameters are required',
      },
    };
  }

  try {
    const results = await searchByName(firstName, lastName);
    if (results && results.length > 0) {
      const matches = results.map((contact: any) => ({
        id: contact.id,
        first_name: contact.properties?.first_name,
        last_name: contact.properties?.last_name,
        job_title: contact.properties?.job_title,
        company: contact.properties?.company,
        location: contact.properties?.location,
        linkedin_url: contact.properties?.linkedin_url,
      }));
      return {
        status: 200,
        body: {
          found: true,
          total: matches.length,
          matches,
          contact: matches[0], // backward compat
        },
      };
    }
    return { status: 200, body: { found: false, total: 0, matches: [] } };
  } catch (error) {
    logger.error('LinkedIn name lookup error', {
      error: (error as Error).message,
    });
    return {
      status: 500,
      body: { success: false, error: 'Name lookup failed' },
    };
  }
}

/**
 * Contact update handler — update an existing contact
 */
export async function handleContactUpdate(
  contactId: string,
  body: any,
  updateContact: UpdateContactFn
): Promise<{ status: number; body: any }> {
  const parsed = contactDataSchema.safeParse(body);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      },
    };
  }

  // Story 57.1: extraction_source is accepted by the schema but NEVER
  // persisted (accepted-but-unstored contract). The update route writes
  // contact_data wholesale into entity properties, so strip the tag here
  // — otherwise it would leak into the KG as a durable Contact property.
  const { extraction_source: _extractionSource, ...contactData } = parsed.data;

  try {
    const result = await updateContact(contactId, {
      contact_data: { ...contactData, emails: undefined, phones: undefined },
      add_emails: normalizeEmails(contactData.emails),
      add_phones: normalizePhones(contactData.phones),
    });

    if (!result.success) {
      return {
        status: 500,
        body: {
          success: false,
          error: result.error || 'Contact update failed',
        },
      };
    }

    return {
      status: 200,
      body: {
        success: true,
        data: { contact: result.data?.contact, updated: true },
      },
    };
  } catch (error) {
    logger.error('LinkedIn contact update error', {
      error: (error as Error).message,
      contactId,
    });
    return {
      status: 500,
      body: { success: false, error: 'Internal server error' },
    };
  }
}
