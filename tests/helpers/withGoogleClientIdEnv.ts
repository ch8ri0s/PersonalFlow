// SPDX-License-Identifier: EUPL-1.2
/**
 * Test helper: register a vitest beforeEach/afterEach pair that sets
 * `process.env.GOOGLE_CLIENT_ID` to a known value for each test in the
 * enclosing `describe`, then restores the prior value on teardown.
 *
 * GmailService.startOAuthFlow throws if `GOOGLE_CLIENT_ID` is empty (see
 * `fix(gmail): fail fast when GOOGLE_CLIENT_ID env is empty`). Gmail
 * test suites that exercise the OAuth-start path therefore have to inject
 * a value at the top of every test. This helper deduplicates the
 * 5-line save/restore boilerplate that previously lived in each suite.
 */
import { beforeEach, afterEach } from 'vitest';

export function withGoogleClientIdEnv(value: string = 'test-client-id'): void {
  const original = { ref: undefined as string | undefined };

  beforeEach(() => {
    original.ref = process.env.GOOGLE_CLIENT_ID;
    process.env.GOOGLE_CLIENT_ID = value;
  });

  afterEach(() => {
    if (original.ref === undefined) {
      delete process.env.GOOGLE_CLIENT_ID;
    } else {
      process.env.GOOGLE_CLIENT_ID = original.ref;
    }
  });
}
