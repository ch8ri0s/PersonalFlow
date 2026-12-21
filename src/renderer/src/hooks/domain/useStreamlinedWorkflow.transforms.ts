// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure contact-method diffing and backend payload shaping for
 * {@link useStreamlinedWorkflow}.
 *
 * These touch no React state -- they are ordinary functions over contact data,
 * which is why they carry the bulk of this feature's unit tests. Split out of
 * the hook to keep it under the 500-line file limit enforced by
 * `npm run check:components`.
 */
import {
  detectCountry,
  getRendererDefaultCountry,
} from '../../utils/phoneFormatter';
import type { StreamlinedContactData } from '../../types/streamlinedContact';
import type { EmailEntry, PhoneEntry } from '../../types/domain/contact';

// =============================================================================
// Contact Method Diff Utilities
// =============================================================================

interface EmailDiff {
  add: Array<{ address: string; is_primary: boolean; type: string }>;
  remove: string[];
  update: Array<{
    id: string;
    address: string;
    is_primary: boolean;
    type: string;
  }>;
}

interface PhoneDiff {
  add: Array<{
    number: string;
    is_primary: boolean;
    type: string;
    country_code: string;
  }>;
  remove: string[];
  update: Array<{
    id: string;
    number: string;
    is_primary: boolean;
    type: string;
  }>;
}

/**
 * Compute diff between original and current email arrays.
 * - Items with id in original but not current → remove
 * - Items without id (new) → add
 * - Items with id in both, with changes → update
 */
export function computeEmailDiff(
  original: EmailEntry[],
  current: EmailEntry[]
): EmailDiff {
  const origById = new Map(original.filter((e) => e.id).map((e) => [e.id!, e]));
  const currById = new Map(current.filter((e) => e.id).map((e) => [e.id!, e]));

  const add = current
    .filter((e) => !e.id)
    .filter((e) => e.value)
    .map((e) => ({
      address: e.value,
      is_primary: e.isPrimary || false,
      type: e.type || 'work',
    }));

  const remove = original
    .filter((e) => e.id && !currById.has(e.id!))
    .map((e) => e.id!);

  const update = current
    .filter((e) => e.id && origById.has(e.id!))
    .filter((e) => {
      const orig = origById.get(e.id!)!;
      return (
        e.value !== orig.value ||
        e.isPrimary !== orig.isPrimary ||
        e.type !== orig.type
      );
    })
    .map((e) => ({
      id: e.id!,
      address: e.value,
      is_primary: e.isPrimary || false,
      type: e.type || 'work',
    }));

  return { add, remove, update };
}

/**
 * Compute diff between original and current phone arrays.
 * Same logic as computeEmailDiff but uses 'number' instead of 'address'.
 */
export function computePhoneDiff(
  original: PhoneEntry[],
  current: PhoneEntry[]
): PhoneDiff {
  const origById = new Map(original.filter((p) => p.id).map((p) => [p.id!, p]));
  const currById = new Map(current.filter((p) => p.id).map((p) => [p.id!, p]));

  // For brand-new phone rows the form doesn't stamp countryCode onto
  // the entry, so fall back to a best-effort detection from the typed
  // value (respects the + prefix) and ultimately to the user's
  // preferred region set on the formatter.
  const add = current
    .filter((p) => !p.id)
    .filter((p) => p.value)
    .map((p) => {
      const country =
        p.countryCode ||
        detectCountry(p.value || '') ||
        getRendererDefaultCountry();
      return {
        number: p.value,
        is_primary: p.isPrimary || false,
        type: p.type || 'mobile',
        country_code: country || '',
      };
    });

  const remove = original
    .filter((p) => p.id && !currById.has(p.id!))
    .map((p) => p.id!);

  const update = current
    .filter((p) => p.id && origById.has(p.id!))
    .filter((p) => {
      const orig = origById.get(p.id!)!;
      return (
        p.value !== orig.value ||
        p.isPrimary !== orig.isPrimary ||
        p.type !== orig.type
      );
    })
    .map((p) => ({
      id: p.id!,
      number: p.value,
      is_primary: p.isPrimary || false,
      type: p.type || 'mobile',
    }));

  return { add, remove, update };
}

// =============================================================================
// Backend Payload Transform
// =============================================================================

interface BackendStreamlinedContactData {
  first_name: string;
  last_name: string;
  job_title: string;
  company: string;
  notes: string;
  linkedin_url: string;
  emails: Array<{
    address: string;
    is_primary: boolean;
    type: string;
    is_verified: boolean;
  }>;
  phones: Array<{
    number: string;
    is_primary: boolean;
    type: string;
    country_code: string;
  }>;
}

/**
 * Transform renderer camelCase form data into the backend snake_case
 * shape expected by contact:streamlined:create
 * (schemas.workflow.streamlinedCreate): emails as {address, is_primary,
 * type, is_verified}, phones as {number, is_primary, type,
 * country_code}, empty rows filtered out.
 *
 * EVERY submit path through the streamlined pipeline MUST go through
 * this helper — submitting raw form data ({value, isPrimary} entries)
 * fails backend Zod validation and the contact is never created.
 */
export function buildWorkflowUpdateContactData(
  formData: StreamlinedContactData
): Record<string, unknown> {
  const contactData: Record<string, unknown> = {};
  if (formData.firstName !== undefined)
    contactData.first_name = formData.firstName;
  if (formData.lastName !== undefined)
    contactData.last_name = formData.lastName;
  if (formData.jobTitle !== undefined)
    contactData.job_title = formData.jobTitle;
  if (formData.companyName !== undefined)
    contactData.company = formData.companyName;
  if (formData.notes !== undefined) contactData.notes = formData.notes;
  if (formData.linkedinUrl !== undefined)
    contactData.linkedin_url = formData.linkedinUrl;
  return contactData;
}

export function toSparseMethodDiff<
  T extends { add: unknown[]; remove: unknown[]; update: unknown[] },
>(diff: T): { add?: T['add']; remove?: T['remove']; update?: T['update'] } {
  return {
    add: diff.add.length ? diff.add : undefined,
    remove: diff.remove.length ? diff.remove : undefined,
    update: diff.update.length ? diff.update : undefined,
  };
}

const EMPTY_METHOD_DIFF = {
  add: [] as never[],
  remove: [] as never[],
  update: [] as never[],
};

/** Email/phone sparse diffs for workflow update; empty when no original snapshot. */
export function sparseContactMethodDiffs(
  formData: StreamlinedContactData,
  originalData?: Partial<StreamlinedContactData>
) {
  if (!originalData) {
    return {
      emails: toSparseMethodDiff(EMPTY_METHOD_DIFF),
      phones: toSparseMethodDiff(EMPTY_METHOD_DIFF),
    };
  }
  return {
    emails: toSparseMethodDiff(
      computeEmailDiff(originalData.emails || [], formData.emails || [])
    ),
    phones: toSparseMethodDiff(
      computePhoneDiff(originalData.phones || [], formData.phones || [])
    ),
  };
}

export function companyChangedOnUpdate(
  formData: StreamlinedContactData,
  originalData?: Partial<StreamlinedContactData>
): boolean {
  if (!originalData) return false;
  return (
    formData.companyName !== originalData.companyName ||
    formData.companyId !== originalData.companyId
  );
}

export function toBackendStreamlinedData(
  formData: StreamlinedContactData
): BackendStreamlinedContactData {
  return {
    first_name: formData.firstName,
    last_name: formData.lastName,
    job_title: formData.jobTitle || '',
    company: formData.companyName || '',
    notes: formData.notes || '',
    linkedin_url: formData.linkedinUrl || '',
    emails: (formData.emails || [])
      .filter((e) => e.value)
      .map((e) => ({
        address: e.value,
        is_primary: e.isPrimary || false,
        type: e.type || 'work',
        is_verified: false,
      })),
    phones: (formData.phones || [])
      .filter((p) => p.value)
      .map((p) => ({
        number: p.value,
        is_primary: p.isPrimary || false,
        type: p.type || 'mobile',
        country_code: '',
      })),
  };
}
