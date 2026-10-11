// SPDX-License-Identifier: EUPL-1.2
// `natural` is CJS: a NAMED import works under bundlers/vitest (cjs-module-lexer)
// but throws SyntaxError under plain Node ESM — which is exactly how the
// chrome-extension e2e project loads this file (via register-electron-stub).
// Default-import + destructure works under both loaders (same fix shape as
// FellegiSunterMatcher.ts).
import natural from 'natural';

const { DoubleMetaphone } = natural;
import {
  EmailNormalizer,
  PhoneNormalizer,
  NameNormalizer,
} from '../../../../../shared/matching/normalize';
import { normalizeCompanyName } from '../../../../../utils/normalizationUtils';
import { normalizeLinkedInUrl } from '../../../../../utils/contactHelpers';
import type { BlockingKeyRepository } from '../../../../../repositories/BlockingKeyRepository';
import type { ContactBlockingKeys } from '../../../../../types/contact-blocking-key';

/**
 * Backend snake_case field names, matching
 * `ContactCreationWorkflowOptions['contact_data']` — callers (the
 * ContactWorkflowFacade tap) pass `contact_data` straight through without a
 * translation layer. All fields are optional; missing/empty input yields a
 * null key for that field (see individual `compute*Key` helpers).
 */
export interface BlockingKeyComputeInput {
  email?: string;
  phone?: string;
  first_name?: string;
  last_name?: string;
  name?: string;
  company?: string;
  linkedin_url?: string;
  properties?: Record<string, unknown>;
}

export interface BlockingKeyServiceDeps {
  repo: BlockingKeyRepository;
}

/**
 * Story 52.3 (Phase B): computes cheap, indexed blocking keys for candidate
 * generation. Each key is a per-field normalization reusing the existing
 * match-side normalizers — this service does NOT reimplement any
 * normalization logic, it only combines their outputs into the
 * `contact_blocking_keys` row shape and persists it via the repository.
 */
export class BlockingKeyService {
  private readonly repo: BlockingKeyRepository;
  private readonly emailNormalizer = new EmailNormalizer();
  private readonly phoneNormalizer = new PhoneNormalizer();
  private readonly nameNormalizer = new NameNormalizer();
  private readonly doubleMetaphone = new DoubleMetaphone();

  constructor(deps: BlockingKeyServiceDeps) {
    this.repo = deps.repo;
  }

  computeKeys(input: BlockingKeyComputeInput): ContactBlockingKeys {
    return {
      emailNorm: this.computeEmailKey(input.email),
      phoneE164: this.computePhoneKey(input.phone),
      nameDm: this.computeNameKey(input),
      companyDomain: this.computeCompanyKey(input.company),
      linkedinUrlNorm: this.computeLinkedinKey(input.linkedin_url),
    };
  }

  upsertForEntity(entityId: string, input: BlockingKeyComputeInput): void {
    const keys = this.computeKeys(input);
    this.repo.upsert(entityId, keys);
  }

  getCandidates(entityId: string, input: BlockingKeyComputeInput): string[] {
    const keys = this.computeKeys(input);
    return this.repo.getCandidates(entityId, keys);
  }

  private computeEmailKey(email?: string): string | null {
    if (!email) return null;
    const normalized = this.emailNormalizer.normalize(email);
    return normalized || null;
  }

  private computePhoneKey(phone?: string): string | null {
    if (!phone) return null;
    const normalized = this.phoneNormalizer.normalize(phone);
    return normalized || null;
  }

  private computeNameKey(input: BlockingKeyComputeInput): string | null {
    // Truthy (not `??`) fallback: an empty-string `name` must still fall back
    // to first/last, otherwise a record with `name: ''` and populated
    // first/last yields a null key and drops out of name-based candidate
    // generation. Matches FellegiSunterMatcher.fullNameOf. (Story 52.3 review)
    const fullName =
      input.name || `${input.first_name ?? ''} ${input.last_name ?? ''}`;
    const normalizedName = this.nameNormalizer.normalize(fullName);
    if (!normalizedName) return null;

    const [primary] = this.doubleMetaphone.process(normalizedName);
    return primary || null;
  }

  private computeCompanyKey(company?: string): string | null {
    if (!company) return null;
    const normalized = normalizeCompanyName(company);
    return normalized || null;
  }

  private computeLinkedinKey(linkedinUrl?: string): string | null {
    if (!linkedinUrl) return null;
    const normalized = normalizeLinkedInUrl(linkedinUrl);
    return normalized || null;
  }
}
