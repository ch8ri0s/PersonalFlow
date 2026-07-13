// SPDX-License-Identifier: EUPL-1.2
/**
 * JobChangeHintService (Epic 55, Story 55.6 — Job-Change Hints from Email
 * Domains).
 *
 * A conservative, precision-biased heuristic that runs per-envelope inside the
 * SAME single Gmail pass as the Epic-46 tag workflow (and 55.4's interaction
 * recording). When an INBOUND corporate sender domain contradicts what the KG
 * knows about a resolved contact, it emits ONE `job_change` "possible job
 * change — verify on LinkedIn" suggestion into the existing unified suggestions
 * inbox. It NEVER edits `works_at`/employment — the diff/apply engine does any
 * real employment change after the user verifies.
 *
 * Precision rules — company→domain matching (emit only when ALL hold):
 *  (a) the domain comes from `envelope.fromEmail` — the contact is the SENDER
 *      (inbound-only; the caller passes the fromEmail-resolved contact id);
 *  (b) the domain is not a public/free provider (`isPublicEmailProvider`);
 *  (c) the contact's current employer has a KNOWN domain (Company
 *      `properties.domain`, falling back to `properties.website`) — the anchor
 *      to contradict. No known company domain ⇒ no hint (precision over
 *      recall: we do not guess a job change from a company we only know by name);
 *  (d) the sender domain does not equal, and is not a SUBDOMAIN of, that
 *      current-employer domain — i.e. the corporate domain CONTRADICTS the
 *      recorded employer.
 * Plus coalescing: not already suppressed, not already pending for the pair.
 *
 * This replaces the earlier "domain shift vs the contact's primary email"
 * heuristic, whose primary-only comparison false-fired for multi-email
 * contacts; anchoring on the company domain fixes that (a work email that
 * matches the current employer's domain no longer fires).
 *
 * Deterministic + on-device: no LLM, no network. Confidence is a constant.
 */

import { isPublicEmailProvider } from '../../../config/publicEmailProviders';
import { EmailNormalizer } from '../../../shared/matching/normalize/Email';
import { logger } from '../../../utils/logger';
import type { EmailHeaderEnvelope } from '../../../plugins/core/types';
import type { JobChangeHintEvaluatorLike } from './EmailMetadataTagWorkflow';
import type {
  JobChangeContactContext,
  JobChangeHintPayload,
  JobChangeHintServiceDeps,
  JobChangeSuggestionRepoLike,
  ContactJobContextReaderLike,
  JobChangeHintSuppressionReaderLike,
} from './JobChangeHintService.types';

/** Stable coalescing / Epic-59 seam. */
export const JOB_CHANGE_SOURCE_CONTEXT = 'job_change_domain_v1';
/** Heuristic confidence constant (not a model output). */
export const JOB_CHANGE_CONFIDENCE = 0.6;

/**
 * Final domain normalization for hint comparisons/keys/payload: lowercase,
 * trim, and strip any trailing dot(s) (`newco.com.` → `newco.com`). Applied
 * once to the extracted sender domain so a trailing-dot/edge-formatted address
 * can't create a non-coalescing duplicate (PATCH 3). Pure + unit-testable.
 */
export function normalizeHintDomain(domain: string): string {
  let normalized = (domain ?? '').trim().toLowerCase();
  // Strip trailing dot(s) without a regex quantifier (avoids ReDoS backtracking).
  while (normalized.endsWith('.')) {
    normalized = normalized.slice(0, -1);
  }
  return normalized;
}

/**
 * True when `sender` IS `known` or a SUBDOMAIN of it (`mail.newco.com` vs
 * `newco.com`). Used for BOTH the known-email-domain and employer-domain
 * checks so a corporate mail subdomain of an already-known/employer domain
 * does not produce a false-positive hint (PATCH 1). Pure + unit-testable.
 */
export function isSameOrSubdomain(sender: string, known: string): boolean {
  if (!sender || !known) return false;
  return sender === known || sender.endsWith('.' + known);
}

/**
 * True when two domains belong to the same organization — equal, or EITHER is a
 * subdomain of the other. Used for the employer-domain check so it is robust to
 * the anchor being a subdomain: a company whose `website` is
 * `https://careers.oldco.com` yields the employer domain `careers.oldco.com`,
 * and a real work email from `jane@oldco.com` (the parent) must still count as
 * the employer — not a contradiction. Pure + unit-testable.
 */
export function domainsRelated(a: string, b: string): boolean {
  return isSameOrSubdomain(a, b) || isSameOrSubdomain(b, a);
}

export class JobChangeHintService implements JobChangeHintEvaluatorLike {
  private readonly contextReader: ContactJobContextReaderLike;
  private readonly suggestionRepo: JobChangeSuggestionRepoLike;
  private readonly suppression: JobChangeHintSuppressionReaderLike;
  private readonly normalizer = new EmailNormalizer();

  constructor(deps: JobChangeHintServiceDeps) {
    this.contextReader = deps.contextReader;
    this.suggestionRepo = deps.suggestionRepo;
    this.suppression = deps.suppression;
  }

  /**
   * Evaluate ONE inbound envelope for a resolved sender contact and emit at
   * most one `job_change` hint. `fromContactId` is the contact the caller
   * resolved from `envelope.fromEmail` specifically (inbound-only — the shared
   * loop's merged participant ids lose from/to/cc direction).
   */
  async evaluate(
    envelope: EmailHeaderEnvelope,
    fromContactId: string
  ): Promise<void> {
    const domain = this.senderDomain(envelope.fromEmail);
    // (a)+(b): a usable, non-public corporate sender domain.
    if (!domain || isPublicEmailProvider(domain)) return;

    // Coalesce: a permanently-dismissed pair never re-surfaces.
    if (this.suppression.isSuppressed(fromContactId, domain)) return;

    const ctx = await this.contextReader.getContactJobContext(fromContactId);
    const employerDomains = ctx?.employer_domains ?? [];

    // (c): company→domain matching needs a KNOWN employer domain to contradict.
    // With none (the KG often stores only a company name), a "possible job
    // change" would be a guess — so emit nothing (precision over recall).
    if (employerDomains.length === 0) return;

    // (d): the sender domain belongs to the current employer — it IS the
    // employer domain, a subdomain of it, OR the registrable parent of an
    // employer domain that was surfaced from a subdomain website. A normal work
    // email, not a change. Only a domain that CONTRADICTS the employer domain is
    // a job-change signal.
    if (employerDomains.some((d) => domainsRelated(domain, d))) return;

    // Coalesce: at most one pending hint per (contact, sender_domain).
    if (await this.hasPendingHint(fromContactId, domain)) return;

    await this.emit(fromContactId, domain, ctx);
  }

  /**
   * Canonicalized (alias-folded), lowercased, trailing-dot-stripped domain of
   * a sender address. The single normalized value feeds every downstream use
   * (suppression key, pending-check, payload) so edge-formatted addresses
   * coalesce instead of duplicating (PATCH 3).
   */
  private senderDomain(fromEmail: string): string {
    const canonical = this.normalizer.normalize(fromEmail ?? '');
    return normalizeHintDomain(this.normalizer.extractDomain(canonical));
  }

  /** True when a pending `job_change` hint already exists for the pair. */
  private async hasPendingHint(
    contactId: string,
    domain: string
  ): Promise<boolean> {
    const pending = await this.suggestionRepo.findWithOptions({
      status: 'pending',
      suggestionType: 'job_change',
      sourceContext: JOB_CHANGE_SOURCE_CONTEXT,
    });
    return pending.some((s) => {
      const p = s.payload as Partial<JobChangeHintPayload>;
      return p.contact_id === contactId && p.sender_domain === domain;
    });
  }

  /** Persist the review-queue hint. Never touches `works_at`/employment. */
  private async emit(
    contactId: string,
    domain: string,
    ctx: JobChangeContactContext | null
  ): Promise<void> {
    const payload: JobChangeHintPayload = {
      contact_id: contactId,
      sender_domain: domain,
      current_company: ctx?.current_company ?? null,
      current_company_id: ctx?.current_company_id ?? null,
    };
    await this.suggestionRepo.create({
      suggestionType: 'job_change',
      payload,
      confidence: JOB_CHANGE_CONFIDENCE,
      sourceContext: JOB_CHANGE_SOURCE_CONTEXT,
    });
    // PII-safe: log the DOMAIN only, never the full sender address
    // (MEMORY: PII-log filters match by substring — a full address could be
    // mangled; a bare domain is safe).
    logger.info('job-change hint emitted', {
      workflow: 'job_change_domain_v1',
      contactId,
      senderDomain: domain,
    });
  }
}
