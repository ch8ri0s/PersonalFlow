// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 89.1 — `loadExternalConnectors()` skips hidden-source connectors
 * (AD-31). Real connector packages are written to a temp userData dir and
 * loaded through the real dynamic import.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.unmock('fs');
vi.unmock('node:fs');

const state = vi.hoisted(() => ({ userData: '' }));

vi.mock('electron', () => ({
  app: { getPath: () => state.userData },
}));

vi.mock('../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  initializeConnectors,
  isHiddenConnector,
} from '../../../src/electron/connectorInit';
import { connectorRegistry } from '../../../src/services/kg/integrations/connectors/ConnectorRegistry';

function writeConnector(dir: string, name: string, sourceType: string): void {
  const pkg = path.join(state.userData, 'connectors', dir);
  fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(
    path.join(pkg, 'index.js'),
    `module.exports = { metadata: { name: ${JSON.stringify(name)}, displayName: ${JSON.stringify(name)}, sourceType: ${JSON.stringify(sourceType)} } };\n`
  );
}

describe('isHiddenConnector', () => {
  it('matches a hidden source by name, case-insensitively', () => {
    expect(isHiddenConnector({ name: 'Outlook', sourceType: 'email' })).toBe(
      true
    );
    expect(isHiddenConnector({ name: 'gmail', sourceType: 'email' })).toBe(
      true
    );
  });

  it('matches any calendar connector, since calendar is hidden for every provider', () => {
    expect(
      isHiddenConnector({ name: 'fastmail-cal', sourceType: 'calendar' })
    ).toBe(true);
    expect(
      isHiddenConnector({
        name: 'other-cal',
        sourceType: ' Calendar ' as never,
      })
    ).toBe(true);
  });

  it('lets a non-hidden connector through', () => {
    expect(isHiddenConnector({ name: 'acme-crm', sourceType: 'crm' })).toBe(
      false
    );
  });
});

describe('initializeConnectors with hidden external connectors', () => {
  const registered: string[] = [];

  beforeEach(() => {
    state.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-connectors-'));
    registered.length = 0;
    vi.spyOn(connectorRegistry, 'register').mockImplementation(((c: {
      metadata: { name: string };
    }) => {
      registered.push(c.metadata.name);
    }) as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(state.userData, { recursive: true, force: true });
  });

  it('registers only the connectors that are not hidden', async () => {
    writeConnector('gmail-pkg', 'gmail', 'email');
    writeConnector('cal-pkg', 'some-calendar', 'calendar');
    writeConnector('acme-pkg', 'acme-crm', 'crm');

    await initializeConnectors({} as never, {} as never);

    expect(registered).toEqual(['acme-crm']);
  });
});
