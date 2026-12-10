// SPDX-License-Identifier: EUPL-1.2
/**
 * `contact:checkDuplicates` input → `SearchService.findDuplicates` properties.
 *
 * The IPC schema speaks the form's shape (`emails: [{ value }]`,
 * `phones: [{ value }]`); `DuplicateSearchService.findDuplicateContacts`
 * reads the contact-storage shape (`emails[].address`, `phones[].number`).
 * Passing the schema shape through unchanged makes every email/phone lookup
 * filter to nothing, so only a name match could ever be found.
 */
import type { z } from 'zod';
import type { workflowCheckDuplicatesSchema } from '../../validation/workflowSchemas';

type CheckDuplicatesInput = z.output<typeof workflowCheckDuplicatesSchema>;

export function toDuplicateSearchProperties(
  params: CheckDuplicatesInput
): Record<string, unknown> {
  const properties: Record<string, unknown> = {
    first_name: params.first_name,
    last_name: params.last_name,
  };

  const emails = (params.emails ?? [])
    .map((e) => e.value.trim())
    .filter(Boolean)
    .map((address, i) => ({ address, is_primary: i === 0 }));
  if (emails.length > 0) properties.emails = emails;

  const phones = (params.phones ?? [])
    .map((p) => p.value.trim())
    .filter(Boolean)
    .map((number, i) => ({ number, is_primary: i === 0 }));
  if (phones.length > 0) properties.phones = phones;

  if (params.job_title) properties.job_title = params.job_title;
  if (params.company) properties.company = params.company;
  return properties;
}
