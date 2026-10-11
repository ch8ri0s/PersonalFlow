// SPDX-License-Identifier: EUPL-1.2
/**
 * Scenario fixture registry — every behavioral invariant the deduplication
 * pipeline must hold gets one entry here. The driver test iterates this
 * array via `describe.each`.
 *
 * Adding a scenario: see `./README.md` for the five-minute walkthrough.
 *
 * @module tests/fixtures/dedup/scenarios
 */

import type { DedupScenario } from '../types';

import { scenario as thresholdInclusive } from './threshold-inclusive';
import { scenario as nameTypoTolerance } from './name-typo-tolerance';
import { scenario as phoneticMatch } from './phonetic-match';
import { scenario as phoneticCodeTierBands } from './phonetic-code-tier-bands';

export const allScenarios: ReadonlyArray<DedupScenario> = Object.freeze([
  thresholdInclusive,
  nameTypoTolerance,
  phoneticMatch,
  phoneticCodeTierBands,
]);
