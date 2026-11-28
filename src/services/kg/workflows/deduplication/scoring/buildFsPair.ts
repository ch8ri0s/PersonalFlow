// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-358: the one place a contact pair becomes the two `FsComparisonRecord`s
 * `UnifiedDedupMatcher.scorePair` scores. The full sweep
 * (`HistoricalDedupSweep`), the background/manual scan
 * (`DuplicateScanService`) and the creation-time check
 * (`creationTimeDedupRouting`) all build their pair here, so given the same
 * fields for two contacts every path scores them the same way.
 *
 * What this does NOT make equal across paths:
 *  - which pairs get scored: the scan still blocks on the properties' email
 *    domain and last-name prefix (`createBlocks`), the sweep on blocking
 *    keys;
 *  - the fields fed in: the sweep and the scan read stored state, but the
 *    creation-time check builds the persisted candidate from its properties
 *    (DW-362);
 *  - same-source: decided by the matcher, not here (DW-361: a side with no
 *    live source record is not same-source on the sweep and the scan alike).
 *
 * DW-347: every email/phone is a candidate key, so a pair can be found
 * through a non-precedence address (A's work address is B's only one). The
 * pair scores the address the two share — each side with its own spelling of
 * it, so the matcher still compares the real strings — not each side's
 * precedence value; with none shared, each keeps its precedence value.
 *
 * DW-359: a role or automated mailbox (info@, team@, noreply@ — see
 * `isRoleEmailAddress`) is not identity evidence. Each side's scoring email
 * is the shared address, role addresses ignored on both sides; else its
 * precedence email when that is not a role address; else its first non-role
 * address in the same precedence order; else none — so a pair sharing only
 * `info@acme.com` scores email as missing, not agree, and a role precedence
 * over a real, different address still scores disagree. Phones
 * and blocking keys are unchanged: a role address still finds candidates.
 *
 * @module deduplication/scoring/buildFsPair
 */
import type { FsComparisonRecord } from './FellegiSunterMatcher';
import { isRoleEmailAddress } from '../../../../../shared/matching/roleEmailAddresses';
import { bufferToFloat32 } from './bufferToFloat32';
import {
  extractEmailExcluding,
  extractSharedEmail,
  extractSharedPhone,
  type BlockingKeyComputeInput,
} from '../blocking/contactKeyFields';

/** One side of a pair: its id, the fields it is scored on, its embedding. */
export interface FsPairSide {
  /** The entity id; `''` for an unpersisted contact (creation time). */
  id: string;
  /**
   * The fields the side is scored on: stored state (sweep, scan) or the
   * properties with their full email/phone lists (`extractScoringFields`).
   */
  fields: BlockingKeyComputeInput;
  /** The stored embedding BLOB, when there is one. */
  embedding?: Buffer | null;
}

/**
 * DW-359: a side's precedence email; when that is a role mailbox, the first
 * non-role address in the same precedence order (so a real mismatch still
 * scores disagree); else none.
 */
function personalEmail(fields: BlockingKeyComputeInput): string | null {
  const { email } = fields;
  if (typeof email !== 'string' || !isRoleEmailAddress(email)) {
    return email ?? null;
  }
  return extractEmailExcluding(fields, isRoleEmailAddress) ?? null;
}

function toFsRecord(
  side: FsPairSide,
  sharedEmail: string | undefined,
  sharedPhone: string | undefined
): FsComparisonRecord {
  const { fields } = side;
  return {
    entityId: side.id,
    email: sharedEmail ?? personalEmail(fields),
    phone: sharedPhone ?? fields.phone ?? null,
    firstName: fields.first_name ?? null,
    lastName: fields.last_name ?? null,
    company: fields.company ?? null,
    linkedinUrl: fields.linkedin_url ?? null,
    embedding: bufferToFloat32(side.embedding),
  };
}

/** The two records the matcher scores for this pair (see module doc). */
export function buildFsPair(
  a: FsPairSide,
  b: FsPairSide
): [FsComparisonRecord, FsComparisonRecord] {
  const email = extractSharedEmail(a.fields, b.fields, isRoleEmailAddress);
  const phone = extractSharedPhone(a.fields, b.fields);
  return [toFsRecord(a, email?.a, phone?.a), toFsRecord(b, email?.b, phone?.b)];
}
