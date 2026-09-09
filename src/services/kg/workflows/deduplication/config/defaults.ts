// SPDX-License-Identifier: EUPL-1.2
/**
 * Default deduplication configuration values.
 *
 * @module deduplication/config/defaults
 */
import type { DeduplicationConfig } from './types';

/**
 * Default deduplication configuration
 *
 * These defaults are carefully chosen based on best practices for CRM deduplication.
 * Each value is documented with its rationale.
 */
export const DEFAULT_DEDUP_CONFIG: DeduplicationConfig = {
  thresholds: {
    // 0.93 minimizes false positives — best practice for CRM auto-merge
    // (raised from 0.85 per deduplication pipeline audit)
    autoMerge: 0.93,
    // 0.65 captures borderline cases for human review
    reviewThreshold: 0.65,
    // Same as review threshold - below this is not a match
    noMatch: 0.65,
  },

  contactWeights: {
    // Email is most discriminative - usually unique per person
    email: 0.35,
    // Phone is reliable but can be shared (family numbers, work)
    phone: 0.25,
    // Names have duplicates in population
    fullName: 0.2,
    // Company provides context
    company: 0.1,
    // Address is supporting evidence
    address: 0.1,
  },

  companyWeights: {
    // Swiss UID is definitive when present
    uid: 0.4,
    // Domain is highly discriminative for web companies
    domain: 0.25,
    // Company name with variations
    name: 0.2,
    // Address for disambiguation
    address: 0.1,
    // Phone as supporting evidence
    phone: 0.05,
  },

  performance: {
    // 100 records balances memory and throughput
    batchSize: 100,
    // 1000 prevents runaway comparisons
    maxBlockSize: 1000,
    // 5 seconds is generous for single comparison
    comparisonTimeout: 5000,
    // Workers offload from main process
    useWorkers: true,
    // 4 concurrent comparisons is reasonable for most machines
    maxConcurrency: 4,
  },

  normalization: {
    // Gmail-style aliases are common
    stripEmailAliases: true,
    // Titles cause false negatives
    stripNameTitles: true,
    // E.164 is the international standard
    useE164Phone: true,
    // Switzerland as default for this CRM
    defaultCountry: 'CH',
    // NFD handles accented characters
    useNFD: true,
    // Swiss address abbreviations are common
    expandSwissAbbreviations: true,
  },

  merge: {
    // Recent data is usually more accurate
    preferRecent: true,
    // Non-empty values are preferred
    preferComplete: true,
    // Manual entry is most trusted, then import, then API
    sourcePriority: ['manual', 'import', 'api', 'sync'],
    // Required for undo functionality
    preserveHistory: true,
    // 90 days is reasonable retention
    historyRetentionDays: 90,
  },

  blocking: {
    // Multiple blocking keys per contact for coverage
    contactKeys: ['email_domain', 'phone_area', 'lastname_initial', 'soundex'],
    // Company blocking keys
    companyKeys: ['domain', 'name_prefix', 'uid'],
    // At least 1 shared key required
    minSharedKeys: 1,
  },

  similarity: {
    // Jaro-Winkler is best for names
    nameAlgorithm: 'jaro_winkler',
    // Standard prefix threshold
    jaroWinklerPrefixThreshold: 0.7,
    // Phonetic catches "John" vs "Jon"
    usePhoneticMatching: true,
    // 10% boost for phonetic match
    phoneticMatchBoost: 0.1,
  },

  clustering: {
    // Limit cluster size to prevent UI issues
    maxClusterSize: 10,
    // Union-Find is efficient
    algorithm: 'union_find',
  },

  fellegiSunter: {
    fields: {
      // Identity key — decisive. Two different people almost never share an
      // email (u=0.001); a true match agrees on it nearly always (m=0.98).
      email: { m: 0.98, u: 0.001 },
      // Identity key — decisive but slightly less unique than email since
      // family/shared work lines exist (u=0.002 vs email's 0.001).
      phone: { m: 0.95, u: 0.002 },
      // Identity key — most decisive of all: a LinkedIn profile URL maps
      // 1:1 to a person (u=0.0005).
      linkedin_url: { m: 0.99, u: 0.0005 },
      // Strong-agreement-required, not decisive alone — names repeat often
      // in a population, so u is materially higher than the identity keys.
      name: { m: 0.85, u: 0.03 },
      // Corroborating only — many unrelated people share an employer, so
      // both m and u sit closer together and the field stays modest either way.
      company: { m: 0.75, u: 0.05 },
    },
    // ACTUALLY executed by FellegiSunterMatcher (unlike the removed
    // top-level `embedding` decoy) — see FsEmbeddingField doc comment.
    embedding: {
      enabled: true,
      // m=0.9: two embeddings of the same person's contact record agree
      // (cosine >= threshold) in the vast majority of true matches.
      m: 0.9,
      // u=0.05: modestly likely for two unrelated contacts to land above
      // the cosine threshold by chance (semantic embeddings cluster more
      // than identity keys), so this field stays corroborating, not decisive.
      u: 0.05,
      // Matches EMBEDDING_SIMILAR_COSINE_THRESHOLD in duplicateMatchStrategies.ts.
      cosineThreshold: 0.85,
    },
  },

  survivorship: {
    // Manual entry and Apple Contacts are user-curated; LinkedIn/Gmail are
    // scraped/derived — mirrors merge.sourcePriority's rationale but keyed
    // by MergeSource-shaped names (Story 52.5) rather than RecordSource.
    // 'apple_contacts', not 'apple': FieldCandidate.source is always the
    // post-`connectorToSource` MergeSource value. 'unknown' (Story 52.7
    // Phase A) is last: the backfill migration's "no connector could be
    // inferred" value must never outrank a real connector.
    sourcePriority: [
      'manual',
      'apple_contacts',
      'linkedin',
      'gmail',
      'unknown',
    ],
  },
};
