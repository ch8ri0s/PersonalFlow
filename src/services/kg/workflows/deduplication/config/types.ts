// SPDX-License-Identifier: EUPL-1.2
/**
 * Deduplication configuration — section types.
 *
 * Split from the former monolith for Phase 3 maintainability.
 * @module deduplication/config/types
 */

/**
 * Match classification thresholds
 *
 * Used to classify duplicate matches into categories based on confidence scores.
 * These thresholds determine whether a match is auto-merged, flagged for review,
 * or considered not a match.
 */
export interface ThresholdConfig {
  /**
   * Confidence score at or above which matches are auto-merged without review.
   * This should be set high enough to minimize false positives.
   *
   * @default 0.93
   * @minimum 0.0
   * @maximum 1.0
   * @example A score of 0.93 means 93% confidence is required for auto-merge
   */
  autoMerge: number;

  /**
   * Confidence score at or above which matches are flagged for human review.
   * Matches between reviewThreshold and autoMerge require user decision.
   *
   * @default 0.65
   * @minimum 0.0
   * @maximum 1.0
   */
  reviewThreshold: number;

  /**
   * Confidence score below which matches are not considered duplicates.
   * This is typically equal to reviewThreshold (matches below are ignored).
   *
   * @default 0.65
   * @minimum 0.0
   * @maximum 1.0
   */
  noMatch: number;
}

/**
 * Contact field weights for composite scoring
 *
 * Determines the relative importance of each field when calculating
 * the overall similarity score between two contacts.
 * All weights MUST sum to 1.0 for normalized scoring.
 *
 * @see FR-032: Composite scoring with configurable weights
 */
export interface ContactWeightsConfig {
  /**
   * Weight for email similarity.
   * Emails are highly discriminative as they're often unique per person.
   *
   * @default 0.35
   */
  email: number;

  /**
   * Weight for phone number similarity.
   * Phones are reliable but can be shared (family, work).
   *
   * @default 0.25
   */
  phone: number;

  /**
   * Weight for full name similarity.
   * Names have many duplicates in the population.
   *
   * @default 0.20
   */
  fullName: number;

  /**
   * Weight for company name similarity.
   * Provides context but is often incomplete.
   *
   * @default 0.10
   */
  company: number;

  /**
   * Weight for address similarity.
   * Supporting evidence, useful for disambiguation.
   *
   * @default 0.10
   */
  address: number;

  /** Index signature for dynamic access */
  [key: string]: number;
}

/**
 * Company field weights for composite scoring
 *
 * Determines the relative importance of each field when calculating
 * the overall similarity score between two companies.
 * All weights MUST sum to 1.0 for normalized scoring.
 */
export interface CompanyWeightsConfig {
  /**
   * Weight for Swiss UID/IDE (unique identifier).
   * Most discriminative - if UID matches, very likely same company.
   *
   * @default 0.40
   */
  uid: number;

  /**
   * Weight for domain similarity.
   * Highly discriminative for companies with web presence.
   *
   * @default 0.25
   */
  domain: number;

  /**
   * Weight for company name similarity.
   * Names can have variations (Inc, AG, etc.) but are important.
   *
   * @default 0.20
   */
  name: number;

  /**
   * Weight for address similarity.
   * Useful but companies can have multiple locations.
   *
   * @default 0.10
   */
  address: number;

  /**
   * Weight for phone similarity.
   * Supporting evidence, not highly discriminative.
   *
   * @default 0.05
   */
  phone: number;

  /** Index signature for dynamic access */
  [key: string]: number;
}

/**
 * Performance tuning configuration
 *
 * Controls batch sizes, timeouts, and optimization strategies
 * to balance speed vs. thoroughness.
 *
 * @see FR-037: Performance optimizations
 */
export interface PerformanceConfig {
  /**
   * Number of records to process in each batch.
   * Larger batches are more efficient but use more memory.
   *
   * @default 100
   * @minimum 10
   * @maximum 1000
   */
  batchSize: number;

  /**
   * Maximum number of candidates to evaluate per blocking key.
   * Limits comparison work when blocking keys are too coarse.
   *
   * @default 1000
   * @minimum 100
   */
  maxBlockSize: number;

  /**
   * Timeout for a single comparison operation in milliseconds.
   * Prevents runaway comparisons (e.g., with LLM verification).
   *
   * @default 5000
   */
  comparisonTimeout: number;

  /**
   * Whether to use Web Workers for heavy computation.
   * Offloads work from the main Electron process.
   *
   * @default true
   */
  useWorkers: boolean;

  /**
   * Maximum number of concurrent comparisons.
   * Controls parallelism to prevent resource exhaustion.
   *
   * @default 4
   */
  maxConcurrency: number;
}

/**
 * Normalization options configuration
 *
 * Controls how data is normalized before comparison.
 * Normalization is critical for reducing false negatives.
 *
 * @see FR-028, FR-029, FR-030: Normalization requirements
 */
export interface NormalizationConfig {
  /**
   * Strip email +aliases (e.g., john+work@gmail.com -> john@gmail.com).
   * Gmail and other providers use + for filtering.
   *
   * @default true
   */
  stripEmailAliases: boolean;

  /**
   * Remove name titles (Dr., Mr., Prof., etc.).
   * Helps match "Dr. John Smith" with "John Smith".
   *
   * @default true
   */
  stripNameTitles: boolean;

  /**
   * Normalize phone numbers to E.164 format.
   * Required for cross-format phone matching.
   *
   * @default true
   */
  useE164Phone: boolean;

  /**
   * Default country code for phone numbers without country prefix.
   * Used when parsing national-format phone numbers.
   *
   * @default 'CH' (Switzerland)
   */
  defaultCountry: string;

  /**
   * Apply NFD (canonical decomposition) to names.
   * Handles accented characters (é -> e + combining accent).
   *
   * @default true
   */
  useNFD: boolean;

  /**
   * Swiss address abbreviations to expand (Str. -> Strasse).
   * Enables matching abbreviated addresses.
   *
   * @default true
   */
  expandSwissAbbreviations: boolean;
}

/**
 * Merge strategy configuration
 *
 * Controls how the "golden record" is created when merging duplicates.
 *
 * @see FR-035: Golden record creation rules
 */
export interface MergeConfig {
  /**
   * Prefer more recently updated values when merging.
   * Uses the entity's updated_at timestamp.
   *
   * @default true
   */
  preferRecent: boolean;

  /**
   * Prefer non-null/non-empty values over null/empty.
   * Completeness wins over emptiness.
   *
   * @default true
   */
  preferComplete: boolean;

  /**
   * Source priority order for field values.
   * Earlier sources take precedence over later ones.
   *
   * @default ['manual', 'import', 'api']
   */
  sourcePriority: ('manual' | 'import' | 'api' | 'sync')[];

  /**
   * Preserve merge history for undo operations.
   * Required for FR-007 (undo merge operations).
   *
   * @default true
   */
  preserveHistory: boolean;

  /**
   * Number of days to retain merge history.
   * After this period, undo may not be possible.
   *
   * @default 90
   */
  historyRetentionDays: number;
}

/**
 * Blocking key configuration
 *
 * Controls which blocking keys are used for performance optimization.
 *
 * @see FR-022: Blocking keys for O(n×k) performance
 */
export interface BlockingConfig {
  /**
   * Blocking keys to use for contacts.
   * Each record can have multiple blocking keys.
   */
  contactKeys: Array<
    | 'email_domain'
    | 'phone_area'
    | 'lastname_initial'
    | 'name_prefix'
    | 'phone_suffix'
    | 'soundex'
  >;

  /**
   * Blocking keys to use for companies.
   */
  companyKeys: Array<'domain' | 'name_prefix' | 'city_name' | 'uid'>;

  /**
   * Minimum number of shared blocking keys required to consider comparison.
   * Higher values reduce comparisons but may miss some duplicates.
   *
   * @default 1
   */
  minSharedKeys: number;
}

/**
 * Similarity algorithm configuration
 *
 * Controls which algorithms are used for each field type.
 *
 * @see FR-031: Field-specific similarity algorithms
 */
export interface SimilarityConfig {
  /**
   * Algorithm for name comparison.
   * Jaro-Winkler is recommended for names (prioritizes prefix matches).
   */
  nameAlgorithm: 'jaro_winkler' | 'levenshtein' | 'token_set_ratio';

  /**
   * Threshold for Jaro-Winkler prefix boost.
   * Characters must match up to this point for bonus.
   *
   * @default 0.7
   */
  jaroWinklerPrefixThreshold: number;

  /**
   * Enable phonetic matching (Double Metaphone).
   * Catches "John" vs "Jon" type variations.
   *
   * @default true
   */
  usePhoneticMatching: boolean;

  /**
   * Phonetic match boost when names sound alike.
   * Added to similarity score when phonetic codes match.
   *
   * @default 0.1
   */
  phoneticMatchBoost: number;
}

/**
 * Clustering configuration for transitive closure
 *
 * @see FR-034: Union-Find clustering
 */
export interface ClusteringConfig {
  /**
   * Maximum size of a duplicate cluster.
   * Prevents runaway clusters from consuming resources.
   *
   * @default 10
   */
  maxClusterSize: number;

  /**
   * Algorithm for transitive closure.
   * Union-Find is efficient for large datasets.
   */
  algorithm: 'union_find' | 'connected_components';
}

/**
 * Fellegi-Sunter per-field agreement weights.
 *
 * `m` = P(field values agree | the two records are a true match).
 * `u` = P(field values agree | the two records are NOT a match, i.e. by chance).
 *
 * A field's contribution to the match score is `log2(m/u)` on agreement
 * (positive, larger when the field is more discriminative) and
 * `log2((1-m)/(1-u))` on disagreement (negative). Both `m` and `u` are
 * probabilities in the open interval `(0, 1)` — they are NOT weights that
 * sum to 1.0 like `ContactWeightsConfig`/`CompanyWeightsConfig`, so they are
 * validated separately (see `validateDeduplicationConfig`).
 *
 * @see FellegiSunterConfig
 */
export interface FsFieldWeights {
  /** P(agree | match) */
  m: number;
  /** P(agree | non-match) */
  u: number;
}

/**
 * Fellegi-Sunter embedding-field configuration (Story 52.4, Phase 1).
 *
 * Unlike the decoy top-level `embedding` block this replaces, this one is
 * ACTUALLY executed by `FellegiSunterMatcher.computeFieldBreakdown`: when
 * `enabled`, both records' `embedding` vectors are compared via cosine
 * similarity, with `m`/`u` following the same Fellegi-Sunter agreement/
 * disagreement log-odds contribution as every other field, and
 * `cosineThreshold` deciding the agree/disagree cutoff.
 *
 * @see FellegiSunterMatcher (`deduplication/scoring/FellegiSunterMatcher.ts`)
 */
export interface FsEmbeddingField extends FsFieldWeights {
  /**
   * Whether embedding-based comparison is executed by the matcher.
   *
   * @default true
   */
  enabled: boolean;

  /**
   * Cosine-similarity threshold at/above which two embeddings "agree".
   * Matches the substrate-spec default used by `duplicateMatchStrategies`'s
   * `EMBEDDING_SIMILAR_COSINE_THRESHOLD`.
   *
   * @default 0.85
   */
  cosineThreshold: number;
}

/**
 * Fellegi-Sunter record-linkage configuration.
 *
 * Hand-set priors for Phase A (Story 52.3). Each field's `m`/`u` pair encodes
 * how discriminative that field is for deciding "same person": identity keys
 * (email, phone, LinkedIn URL) are decisive — high `m`, very low `u`, because
 * two different people almost never share one by chance. `name` requires
 * strong (phonetic) agreement but is far more common to coincidentally match
 * in a population, so `u` is materially higher. `company` is corroborating
 * only — many unrelated people share an employer, so both `m` and `u` are
 * pulled toward the middle and its weight stays modest either way.
 *
 * These are informally calibrated ("Android-tier priors" — reasonable
 * order-of-magnitude estimates, not fit against labeled data) for Phase A.
 *
 * ## Offline recalibration path (future work)
 *
 * When a labeled corpus of confirmed-match / confirmed-non-match contact
 * pairs is available:
 *   1. Export a labeled corpus of contact pairs (confirmed duplicates +
 *      confirmed distinct records) from the review history / merge audit log.
 *   2. Re-estimate `m`/`u` per field with Splink's Fellegi-Sunter EM
 *      estimator (https://moj-analytical-services.github.io/splink/), backed
 *      by DuckDB for the comparison-vector computation (both run offline,
 *      outside the Electron app — no runtime dependency is introduced).
 *   3. Replace the hand-set values below with the estimated `m`/`u` pairs,
 *      updating this doc comment with the corpus size/date used.
 *
 * @see FellegiSunterMatcher (`deduplication/scoring/FellegiSunterMatcher.ts`)
 * @see FR-039: System MUST NOT have magic numbers in code
 */
export interface FellegiSunterConfig {
  /** Per-field agreement weights, keyed by comparison field. */
  fields: {
    /** Identity key. Decisive: two people almost never share an email. */
    email: FsFieldWeights;
    /** Identity key. Decisive, slightly less unique than email (shared family/work lines). */
    phone: FsFieldWeights;
    /** Identity key. Most decisive — a LinkedIn profile URL is 1:1 with a person. */
    linkedin_url: FsFieldWeights;
    /** Strong-agreement-required. Names repeat often in a population, so `u` is higher. */
    name: FsFieldWeights;
    /** Corroborating only. Many unrelated people share an employer. */
    company: FsFieldWeights;
  };

  /**
   * Optional embedding-based field comparison (Story 52.4, Phase 1).
   * Undefined/omitted means the matcher skips embedding comparison entirely
   * (no field is added to the breakdown). `DEFAULT_DEDUP_CONFIG` sets this
   * to an enabled default so it is exercised out of the box.
   */
  embedding?: FsEmbeddingField;
}

/**
 * Per-field survivorship configuration (Story 52.5, Phase A).
 *
 * Drives the read-time survivorship engine's `FieldStrategyRegistry`:
 * `sourcePriority` is the config-owned order used by `single`/`manual`
 * strategies to pick a winner (and by `multi` to order, not drop, its
 * union), keyed by connector-shaped source names (Story 52.5) rather than
 * `MergeConfig.sourcePriority`'s `RecordSource` values. `fieldStrategies` is
 * an optional per-field override of the registry's default field→strategy
 * map, so reclassifying a field is a config change, not a code change.
 */
export interface SurvivorshipConfig {
  /**
   * Source priority order for the survivorship engine's `single`/`manual`
   * strategies. Earlier sources take precedence over later ones. Values
   * are `MergeSource`-shaped (e.g. `'apple_contacts'`, not `'apple'`).
   *
   * @default ['manual', 'apple_contacts', 'linkedin', 'gmail']
   */
  sourcePriority: string[];

  /**
   * Optional per-field strategy override, keyed by field name.
   */
  fieldStrategies?: Record<string, 'single' | 'multi' | 'manual'>;
}

/**
 * Complete deduplication configuration
 *
 * This is the master configuration object containing all deduplication settings.
 * All tunable parameters are documented with their purpose and defaults.
 */
export interface DeduplicationConfig {
  /** Match classification thresholds */
  thresholds: ThresholdConfig;

  /** Contact field weights (must sum to 1.0) */
  contactWeights: ContactWeightsConfig;

  /** Company field weights (must sum to 1.0) */
  companyWeights: CompanyWeightsConfig;

  /** Performance tuning parameters */
  performance: PerformanceConfig;

  /** Normalization options */
  normalization: NormalizationConfig;

  /** Merge strategy rules */
  merge: MergeConfig;

  /** Blocking key configuration */
  blocking: BlockingConfig;

  /** Similarity algorithm settings */
  similarity: SimilarityConfig;

  /** Clustering configuration */
  clustering: ClusteringConfig;

  /** Fellegi-Sunter record-linkage per-field agreement weights */
  fellegiSunter: FellegiSunterConfig;

  /** Per-field survivorship engine configuration (Story 52.5, Phase A) */
  survivorship?: SurvivorshipConfig;
}
