// SPDX-License-Identifier: EUPL-1.2
/**
 * System and data source operation validation schemas.
 */
import { z } from 'zod';
import { evaluateExternalWebUrl } from '../security/externalUrlPolicy';

export const systemOperationSchema = z.object({
  action: z.enum(['log']),
  data: z.unknown().optional(),
});

export const entityGetByTypeSchema = z.object({
  type: z.string().min(1),
  // Story 55.3: the `verification_stale` flag (and optional ISO cutoff) drive
  // the live-path staleness filter. `.passthrough()` keeps existing ad-hoc
  // filter keys (e.g. `company_id`) accepted while validating the new fields.
  filters: z
    .object({
      verification_stale: z.boolean().optional(),
      verification_stale_before: z.string().datetime().optional(),
      // Story 95.3: the "People I know" filter.
      known_personally: z.boolean().optional(),
    })
    .passthrough()
    .optional(),
  sort: z
    .array(
      z.object({
        field: z
          .string()
          .min(1)
          .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, 'Invalid column name'),
        direction: z.enum(['asc', 'desc']).optional(),
      })
    )
    .optional(),
  limit: z.number().int().positive().optional(),
  offset: z.number().int().min(0).optional(),
  lightweight: z.boolean().optional(),
});

const ALLOWED_EXTERNAL_HOSTNAMES = new Set([
  'linkedin.com',
  'www.linkedin.com',
  'github.com',
  'www.github.com',
  'accounts.google.com',
  'mail.google.com',
  'calendar.google.com',
  'support.google.com',
  'docs.google.com',
  'drive.google.com',
  'personalflow.app',
  'www.personalflow.app',
  // Product site: download and help pages (owner decision 2026-12-11).
  'www.personalflow.ai',
]);

export const systemOpenExternalSchema = z.object({
  url: z
    .string()
    .url('Invalid URL provided')
    .refine(
      (url) => {
        try {
          const parsed = new URL(url);
          if (
            !['https:', 'http:', 'mailto:', 'tel:'].includes(parsed.protocol)
          ) {
            return false;
          }
          // Reject mailto: URIs with query parameters (cc, bcc, subject, body
          // can be abused for email header injection)
          if (parsed.protocol === 'mailto:' && url.includes('?')) {
            return false;
          }
          return true;
        } catch {
          return false;
        }
      },
      {
        message:
          'Only https, http, mailto, and tel URLs are allowed. mailto: URIs must not contain query parameters.',
      }
    )
    .refine(
      (url) => {
        // DW-1282: web links follow the same policy as the main window's
        // window-open handler (no embedded credentials, no IP host). The host
        // allowlist below stays as this path's stricter rule.
        const verdict = evaluateExternalWebUrl(url);
        return verdict.allowed || verdict.reason === 'scheme_not_allowed';
      },
      {
        message:
          'Web URLs must not embed a username or password, or use an IP address as host.',
      }
    )
    .refine(
      (url) => {
        try {
          const parsed = new URL(url);
          if (parsed.protocol === 'mailto:' || parsed.protocol === 'tel:')
            return true;
          const hostname = parsed.hostname.toLowerCase();
          return ALLOWED_EXTERNAL_HOSTNAMES.has(hostname);
        } catch {
          return false;
        }
      },
      {
        message:
          'URL hostname is not on the allowlist of permitted external destinations.',
      }
    ),
});

export const dataSourceScanStartSchema = z.object({
  incremental: z.boolean().optional().default(false),
  max_emails: z.number().int().positive().optional(),
});
export const dataSourceScanCancelSchema = z.object({});
export const dataSourceScanProgressSchema = z.object({});
export const dataSourceScanStatusSchema = z.object({});
export const dataSourceRefreshSchema = z.object({
  max_emails: z.number().int().positive().optional(),
  force: z.boolean().optional(),
});
export const dataSourceDisconnectSchema = z.object({});

export const systemSchemas = {
  openExternal: systemOpenExternalSchema,
  operation: systemOperationSchema,
  entityGetByType: entityGetByTypeSchema,
};

export const dataSourceSchemas = {
  scanStart: dataSourceScanStartSchema,
  scanCancel: dataSourceScanCancelSchema,
  scanProgress: dataSourceScanProgressSchema,
  scanStatus: dataSourceScanStatusSchema,
  refresh: dataSourceRefreshSchema,
  disconnect: dataSourceDisconnectSchema,
};
