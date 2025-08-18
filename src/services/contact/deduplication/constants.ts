/**
 * Configuration constants for deduplication services
 * Eliminates magic numbers and centralizes configuration
 */
export const DeduplicationConstants = {
  // Confidence thresholds
  CONFIDENCE_THRESHOLDS: {
    FUZZY_MATCHING_MINIMUM: 60,
    HIGH_CONFIDENCE: 85,
    PERFECT_MATCH: 95,
    LLM_DEFAULT: 70
  },

  // Cache settings
  CACHE: {
    DEFAULT_TTL_MINUTES: 5,
    MAX_CACHE_SIZE: 1000,
    CLEANUP_INTERVAL_MINUTES: 30
  },

  // Contact filtering limits
  CONTACT_LIMITS: {
    MAX_EXISTING_CONTACTS: 50,
    MAX_VECTOR_CANDIDATES: 50,
    INTELLIGENT_SAMPLE_SIZE: 25,
    RANDOM_SAMPLE_SIZE: 10
  },

  // String similarity settings
  STRING_SIMILARITY: {
    LEVENSHTEIN_MAX_DISTANCE: 3,
    FIRSTNAME_MAX_DISTANCE: 2,
    LASTNAME_MAX_DISTANCE: 3,
    HIGH_SIMILARITY_THRESHOLD: 0.8,
    SUBSTRING_BONUS: 0.1,
    PREFIX_SUFFIX_WEIGHT: 0.1
  },

  // LLM settings
  LLM: {
    MAX_TOKENS: 2000,
    TEMPERATURE: 0.1,
    CONTEXT_LENGTH_LIMIT: 200,
    RETRY_ATTEMPTS: 2
  },

  // Vector embedding settings
  VECTOR: {
    DEFAULT_MODEL: 'intfloat/e5-small-v2',
    DEFAULT_DIMENSIONS: 384,
    SIMILARITY_THRESHOLD: 0.7,
    MAX_SEARCH_RESULTS: 50
  },

  // Monitoring and performance
  PERFORMANCE: {
    OPERATION_TIMEOUT_MS: 30000,
    MAX_BATCH_SIZE: 100,
    ASYNC_PROCESSING_THRESHOLD: 25
  },

  // Strategy priorities (higher = more preferred)
  STRATEGY_PRIORITIES: {
    VECTOR_EMBEDDING: 100,
    LLM_ANALYSIS: 80,
    FUZZY_MATCHING: 40,
    EXACT_MATCHING: 20
  },

  // Field weights for matching
  FIELD_WEIGHTS: {
    FIRST_NAME: 0.4,
    LAST_NAME: 0.6,
    EMAIL: 0.9,
    PHONE: 0.7,
    COMPANY: 0.5,
    JOB_TITLE: 0.3
  },

  // Name variations and nicknames
  COMMON_NICKNAMES: {
    roger: ['rod', 'roge'],
    jonathan: ['jon', 'jonny', 'jonathan'],
    michael: ['mike', 'mikey', 'mick'],
    elizabeth: ['liz', 'lizzy', 'beth', 'betty'],
    william: ['will', 'bill', 'billy'],
    robert: ['rob', 'bob', 'bobby'],
    richard: ['rick', 'dick', 'richie'],
    jennifer: ['jen', 'jenny', 'jenn'],
    katherine: ['kate', 'katie', 'kathy', 'cathy'],
    christopher: ['chris', 'topher', 'kit'],
    alexander: ['alex', 'sandy', 'xander'],
    anthony: ['tony', 'ant'],
    benjamin: ['ben', 'benny'],
    daniel: ['dan', 'danny'],
    matthew: ['matt', 'matty'],
    nicholas: ['nick', 'nicky'],
    patricia: ['pat', 'patty', 'trish'],
    thomas: ['tom', 'tommy']
  }
} as const;

/**
 * Default deduplication configuration
 */
export const DEFAULT_DEDUPLICATION_CONFIG = {
  enabled: true,
  confidenceThreshold: DeduplicationConstants.CONFIDENCE_THRESHOLDS.LLM_DEFAULT,
  checkFields: ['firstName', 'lastName', 'emails', 'phones', 'company'] as string[],
  maxExistingContacts: DeduplicationConstants.CONTACT_LIMITS.MAX_EXISTING_CONTACTS,
  cacheDurationMinutes: DeduplicationConstants.CACHE.DEFAULT_TTL_MINUTES
};

/**
 * Prompt configuration constants
 */
export const PROMPT_CONSTANTS = {
  DEDUPLICATION_PROMPT_KEY: 'contact-deduplication',
  CONFIDENCE_THRESHOLD_PATTERNS: [
    /CONFIDENCE_THRESHOLD\s*[:=]\s*(\d{1,3})/i,
    /confidenceThreshold\s*[:=]\s*(\d{1,3})/i,
    /"confidenceThreshold"\s*:\s*(\d{1,3})/i
  ]
} as const;