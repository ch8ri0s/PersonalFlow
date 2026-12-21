// SPDX-License-Identifier: EUPL-1.2
/**
 * Guard: the two SonarQube Cloud config files must not drift.
 *
 * Automatic Analysis reads only `.sonarcloud.properties`; sonar-scanner,
 * the sonarqube-cli and any CI-based scan read `sonar-project.properties`.
 * The scope (sources/tests split, exclusions, CPD exclusions) is authored in
 * `sonar-project.properties` and copied into `.sonarcloud.properties`. Before
 * this guard existed the AutoScan copy lived in the SonarCloud UI and had
 * silently lost `sonar.exclusions` entirely.
 */

import { describe, expect, it, vi } from 'vitest';

// The global setup stubs readFileSync with 'mock-file-content' — this guard
// must read the real files, or every assertion passes on an empty map.
vi.unmock('fs');

import { readFileSync } from 'fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');

/** Keys Automatic Analysis cannot run without — the reason the file exists. */
const REQUIRED_AUTOSCAN_KEYS = [
  'sonar.sources',
  'sonar.tests',
  'sonar.test.inclusions',
  'sonar.exclusions',
  'sonar.cpd.exclusions',
];

function parseProperties(file: string): Map<string, string> {
  const props = new Map<string, string>();
  for (const raw of readFileSync(resolve(ROOT, file), 'utf8').split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    props.set(line.slice(0, eq).trim(), line.slice(eq + 1).trim());
  }
  return props;
}

describe('SonarQube config files stay in sync', () => {
  const canonical = parseProperties('sonar-project.properties');
  const autoscan = parseProperties('.sonarcloud.properties');

  it('.sonarcloud.properties carries every scope key AutoScan needs', () => {
    for (const key of REQUIRED_AUTOSCAN_KEYS) {
      expect(
        autoscan.has(key),
        `${key} missing from .sonarcloud.properties`
      ).toBe(true);
    }
  });

  it('every .sonarcloud.properties value matches sonar-project.properties', () => {
    for (const [key, value] of autoscan) {
      expect(
        canonical.get(key),
        `${key} drifted — copy it from sonar-project.properties`
      ).toBe(value);
    }
  });

  it('test files are excluded from sources exactly as they are included as tests', () => {
    const exclusions = new Set(canonical.get('sonar.exclusions')?.split(','));
    for (const pattern of canonical.get('sonar.test.inclusions')?.split(',') ??
      []) {
      expect(
        exclusions.has(pattern),
        `${pattern} is a test pattern but not excluded from sources`
      ).toBe(true);
    }
  });
});
