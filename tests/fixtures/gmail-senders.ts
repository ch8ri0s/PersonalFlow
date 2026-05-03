/**
 * Story 5.13 — labelled fixture corpus for the two-stage Gmail sender
 * classifier (`ContactClassifier`).
 *
 * The 200+ hand-labelled fixtures live in the sibling `gmail-senders.json`
 * data file. This module is a thin TypeScript wrapper that types the import
 * and re-exports for tests to consume.
 *
 * Why JSON: SonarCloud's CPD analyser scans TS object-literal arrays and
 * flags repeating shapes as "duplicate code" even when each entry is unique
 * data. Moving the data to a `.json` file (which Sonar's TS analyser doesn't
 * scan for duplication) avoids the false positive without any test-side
 * change.
 *
 * Each fixture carries:
 *  - `email`             real-looking address (or canonical edge case)
 *  - `displayName`       optional display name (often the only signal we have)
 *  - `headers`           lower-cased header map; only set when the fixture is
 *                        meant to exercise the RFC header rules
 *  - `expected`          ContactType ground truth
 *  - `shouldFilter`      true ⇔ classifier should drop (should_create_suggestion === false)
 *  - `source`            real-world | synthetic | edge-case
 *  - `category`          coarse bucket the corpus uses to compute per-bucket
 *                        recall + precision metrics
 *  - `note`              short explainer for surprising / borderline cases
 *
 * Domains, names and headers are realistic but not real personal data. No PII.
 */
import type { ContactType } from '../../src/services/kg/integrations/ContactClassifier';
import senderFixturesJson from './gmail-senders.json';

export type FixtureCategory =
  | 'personal'
  | 'business'
  | 'newsletter'
  | 'transactional'
  | 'marketing'
  | 'noreply'
  | 'bounce'
  | 'ambiguous'
  | 'international';

export type FixtureSource = 'real-world' | 'synthetic' | 'edge-case';

export interface SenderFixture {
  email: string;
  displayName?: string;
  headers?: Record<string, string>;
  expected: ContactType;
  shouldFilter: boolean;
  source: FixtureSource;
  category: FixtureCategory;
  note?: string;
}

// The JSON is hand-labelled, but TS can't infer the literal-union types
// (`expected`, `category`, `source`) from the `string`-typed JSON keys —
// cast through `unknown` so consumers get the precise SenderFixture[] shape.
export const senderFixtures: SenderFixture[] =
  senderFixturesJson as unknown as SenderFixture[];
