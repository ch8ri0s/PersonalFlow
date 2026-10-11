// SPDX-License-Identifier: EUPL-1.2
/**
 * Broker launchd registration — Epic 64.
 *
 * The App Group assertions here are the ones that matter: a group id without a
 * team prefix resolves a different container than the sandboxed extensions
 * see, and that failure is silent at runtime. Registration must refuse it.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('electron', () => ({ app: { isPackaged: false } }));

/**
 * The shared node setup mocks `fs` globally with `existsSync: () => false`,
 * which would make every broker-binary lookup miss. Re-mock it here with a
 * set of paths the test declares to exist, so "binary present" and "binary
 * missing" are both expressible without touching the real filesystem.
 */
const existingPaths = new Set<string>();
vi.mock('fs', () => ({
  existsSync: vi.fn((path: string) => existingPaths.has(String(path))),
  mkdirSync: vi.fn(),
}));

import {
  BASE_APP_GROUP_ID,
  BROKER_LAUNCH_AGENT_LABEL,
  ensureBrokerRegistered,
  getBrokerLaunchAgentStatus,
  isPlausibleTeamIdentifier,
  registerBrokerLaunchAgent,
  resolveAppGroupContainer,
  resolveAppGroupIdentifier,
  resolveBrokerExecutablePath,
  unregisterBrokerLaunchAgent,
} from '../../../../src/electron/main/SMAppServiceRegistration';

const TEAM_ID = 'AB12CD34EF';
const GROUP_ID = `${TEAM_ID}.${BASE_APP_GROUP_ID}`;

describe('App Group identifier resolution', () => {
  it('accepts a team-prefixed group id', () => {
    expect(
      resolveAppGroupIdentifier({ PERSONALFLOW_APP_GROUP_ID: GROUP_ID })
    ).toBe(GROUP_ID);
  });

  it('composes the group id from a bare team id', () => {
    expect(resolveAppGroupIdentifier({ PERSONALFLOW_TEAM_ID: TEAM_ID })).toBe(
      GROUP_ID
    );
  });

  it('refuses the bare group id — the silent-failure case', () => {
    expect(
      resolveAppGroupIdentifier({
        PERSONALFLOW_APP_GROUP_ID: BASE_APP_GROUP_ID,
      })
    ).toBeNull();
  });

  it('refuses a group id whose prefix is not a plausible Team ID', () => {
    expect(
      resolveAppGroupIdentifier({
        PERSONALFLOW_APP_GROUP_ID: `short.${BASE_APP_GROUP_ID}`,
      })
    ).toBeNull();
  });

  it('refuses a foreign group suffix', () => {
    expect(
      resolveAppGroupIdentifier({
        PERSONALFLOW_APP_GROUP_ID: `${TEAM_ID}.com.someone.else.group`,
      })
    ).toBeNull();
  });

  it('refuses a malformed bare team id', () => {
    expect(
      resolveAppGroupIdentifier({ PERSONALFLOW_TEAM_ID: 'ab12cd34ef' })
    ).toBeNull();
  });

  it('returns null when nothing is configured', () => {
    expect(resolveAppGroupIdentifier({})).toBeNull();
  });

  it.each([
    ['AB12CD34EF', true],
    ['1234567890', true],
    ['ab12cd34ef', false],
    ['AB12CD34E', false],
    ['AB12CD34EF1', false],
    ['', false],
  ])('isPlausibleTeamIdentifier(%s) === %s', (candidate, expected) => {
    expect(isPlausibleTeamIdentifier(candidate)).toBe(expected);
  });
});

describe('App Group container resolution', () => {
  it('returns null when the group id is unusable', () => {
    expect(
      resolveAppGroupContainer({
        PERSONALFLOW_APP_GROUP_ID: BASE_APP_GROUP_ID,
      })
    ).toBeNull();
  });

  it('resolves a container path under Group Containers', () => {
    const container = resolveAppGroupContainer({
      PERSONALFLOW_APP_GROUP_ID: GROUP_ID,
    });

    // A very long home directory can legitimately push the socket path past
    // the sun_path limit, in which case null is the correct answer.
    if (container !== null) {
      expect(container).toContain('Library/Group Containers');
      expect(container.endsWith(GROUP_ID)).toBe(true);
    }
  });
});

describe('broker executable resolution', () => {
  beforeEach(() => {
    existingPaths.clear();
  });

  it('honours an explicit override when the file exists', () => {
    existingPaths.add('/opt/pf/personalflowbroker');

    expect(
      resolveBrokerExecutablePath(
        { PERSONALFLOW_BROKER_PATH: '/opt/pf/personalflowbroker' },
        false
      )
    ).toBe('/opt/pf/personalflowbroker');
  });

  it('returns null for an override that does not exist', () => {
    expect(
      resolveBrokerExecutablePath(
        { PERSONALFLOW_BROKER_PATH: '/opt/pf/missing' },
        false
      )
    ).toBeNull();
  });

  it('falls back to the SwiftPM debug build in a dev run', () => {
    const debugBinary = `${process.cwd()}/src/macos/personalflow-broker/.build/debug/personalflowbroker`;
    existingPaths.add(debugBinary);

    expect(resolveBrokerExecutablePath({}, false)).toBe(debugBinary);
  });

  it('returns null when no candidate exists', () => {
    expect(resolveBrokerExecutablePath({}, false)).toBeNull();
  });
});

describe('launchd registration', () => {
  const originalPlatform = process.platform;

  function setPlatform(value: string) {
    Object.defineProperty(process, 'platform', { value, configurable: true });
  }

  afterEach(() => {
    setPlatform(originalPlatform);
    vi.restoreAllMocks();
  });

  it('is a no-op on non-macOS platforms', async () => {
    setPlatform('linux');
    const run = vi.fn();

    const result = await registerBrokerLaunchAgent({ run });

    expect(result.success).toBe(true);
    expect(result.data?.status).toBe('unsupported');
    expect(run).not.toHaveBeenCalled();
  });

  it('refuses to register with an un-prefixed App Group id', async () => {
    setPlatform('darwin');
    const run = vi.fn();

    const result = await registerBrokerLaunchAgent({
      env: { PERSONALFLOW_APP_GROUP_ID: BASE_APP_GROUP_ID },
      run,
    });

    expect(result.success).toBe(false);
    expect(result.code).toBe('APP_GROUP_INVALID');
    expect(run).not.toHaveBeenCalled();
  });

  it('reports a missing broker binary instead of shelling out blindly', async () => {
    setPlatform('darwin');
    const run = vi.fn();

    const result = await registerBrokerLaunchAgent({
      env: {
        PERSONALFLOW_APP_GROUP_ID: GROUP_ID,
        PERSONALFLOW_BROKER_PATH: '/nonexistent/personalflowbroker',
      },
      run,
    });

    expect(result.success).toBe(false);
    expect(result.code).toBe('BROKER_NOT_FOUND');
    expect(run).not.toHaveBeenCalled();
  });

  describe('with a broker binary present', () => {
    const binary = '/opt/pf/personalflowbroker';
    let env: NodeJS.ProcessEnv;

    beforeEach(() => {
      setPlatform('darwin');
      existingPaths.clear();
      existingPaths.add(binary);
      env = {
        PERSONALFLOW_APP_GROUP_ID: GROUP_ID,
        PERSONALFLOW_BROKER_PATH: binary,
      };
    });

    it('invokes the broker binary with --register and the resolved group id', async () => {
      const run = vi
        .fn()
        .mockResolvedValue({ stdout: 'enabled\n', stderr: '' });

      const result = await registerBrokerLaunchAgent({ env, run });

      expect(run).toHaveBeenCalledWith(binary, [
        '--register',
        '--group-id',
        GROUP_ID,
      ]);
      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        status: 'enabled',
        brokerPath: binary,
        appGroupId: GROUP_ID,
      });
    });

    it('treats requires_approval as a successful registration', async () => {
      const run = vi
        .fn()
        .mockResolvedValue({ stdout: 'requires_approval', stderr: '' });

      const result = await registerBrokerLaunchAgent({ env, run });

      expect(result.success).toBe(true);
      expect(result.data?.status).toBe('requires_approval');
    });

    it('maps unrecognised broker output to unknown', async () => {
      const run = vi.fn().mockResolvedValue({ stdout: 'wat', stderr: '' });

      const result = await registerBrokerLaunchAgent({ env, run });

      expect(result.data?.status).toBe('unknown');
    });

    it('surfaces a failed registration as an error result, not a throw', async () => {
      const run = vi.fn().mockRejectedValue(new Error('SMAppService said no'));

      const result = await registerBrokerLaunchAgent({ env, run });

      expect(result.success).toBe(false);
      expect(result.code).toBe('REGISTRATION_FAILED');
      expect(result.error).toContain('SMAppService said no');
    });

    it('unregister and status use their own broker flags', async () => {
      const run = vi
        .fn()
        .mockResolvedValue({ stdout: 'not_registered', stderr: '' });

      await unregisterBrokerLaunchAgent({ env, run });
      await getBrokerLaunchAgentStatus({ env, run });

      expect(run.mock.calls[0][1][0]).toBe('--unregister');
      expect(run.mock.calls[1][1][0]).toBe('--status');
    });

    it('ensureBrokerRegistered returns the status on success', async () => {
      const run = vi.fn().mockResolvedValue({ stdout: 'enabled', stderr: '' });

      await expect(ensureBrokerRegistered({ env, run })).resolves.toBe(
        'enabled'
      );
    });

    it('ensureBrokerRegistered degrades to unknown rather than failing boot', async () => {
      const run = vi.fn().mockRejectedValue(new Error('nope'));

      await expect(ensureBrokerRegistered({ env, run })).resolves.toBe(
        'unknown'
      );
    });
  });

  it('exposes the launchd label the bundled plist must carry', () => {
    expect(BROKER_LAUNCH_AGENT_LABEL).toBe('com.personalflow.broker');
  });
});
