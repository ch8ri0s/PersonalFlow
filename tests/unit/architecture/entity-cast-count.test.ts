// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { join } from 'path';
import { scanCasts } from './_helpers/scanEntityCasts';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');

const SRC_DIR = join(__dirname, '../../../src');

describe('Architecture: Entity cast count', () => {
  it('has at most 1 justified `as Entity` cast in src/', () => {
    const matches = scanCasts(SRC_DIR);
    expect(matches.length).toBeLessThanOrEqual(1);
  });

  it('the one remaining cast is in AuditLogService.ts with a justification comment', () => {
    const matches = scanCasts(SRC_DIR);
    if (matches.length === 0) return; // zero is also acceptable
    expect(matches).toHaveLength(1);
    expect(matches[0]?.file).toContain(
      'src/services/kg/privacy/AuditLogService.ts'
    );

    const src = fs.readFileSync(
      join(__dirname, '../../../src/services/kg/privacy/AuditLogService.ts'),
      'utf8'
    );
    expect(src).toMatch(/non-null asserted after !success guard/);
  });
});
