/**
 * E2E Test Utilities
 *
 * This module exports all E2E test utilities for easy importing.
 *
 * @example
 * ```typescript
 * import { Tags, tagged } from './utils';
 * import { createVisualHelper, standardVisualTest } from './utils';
 * ```
 */

export {
  Tags,
  tagged,
  isTagActive,
  isTagExcluded,
  TagCombinations,
  type TestTag,
} from './test-tags';

export {
  VisualRegressionHelper,
  createVisualHelper,
  standardVisualTest,
  DEFAULT_THRESHOLDS,
  DYNAMIC_CONTENT_SELECTORS,
  type VisualComparisonOptions,
  type VisualTestResult,
  type ComponentState,
} from './visual-regression';

export {
  A11yHelper,
  A11yError,
  createA11yHelper,
  injectAxe,
  checkA11y,
  checkElementA11y,
  formatViolations,
  DEFAULT_A11Y_OPTIONS,
  COMMON_EXCLUSIONS,
  PERSONALFLOW_A11Y_PRESETS,
  type A11yAuditResult,
  type A11yCheckOptions,
  type A11yViolation,
  type ImpactLevel,
  type WCAGLevel,
} from './accessibility';
