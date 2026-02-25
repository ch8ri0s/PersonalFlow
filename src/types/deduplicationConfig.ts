/**
 * Shared Deduplication Configuration Re-export
 *
 * Re-exports deduplication config types and constants from the backend
 * so that renderer code can import from `src/types/` (included in
 * tsconfig.renderer.json) instead of `src/services/` (excluded).
 *
 * The underlying DeduplicationConfig module is a pure type + constant
 * file with no Node.js dependencies, making it safe for both processes.
 */
export {
  DEFAULT_DEDUP_CONFIG,
  type DeduplicationConfig,
  type ThresholdConfig,
  type ContactWeightsConfig,
  type CompanyWeightsConfig,
} from '../services/kg/workflows/deduplication/config/DeduplicationConfig';
