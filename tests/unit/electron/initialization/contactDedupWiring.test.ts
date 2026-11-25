// SPDX-License-Identifier: EUPL-1.2
/**
 * contactDedupWiring — DW-282 composition root for `PluginContext.
 * contactDedup`: only plugins that create contacts outside the facade get
 * the port; it runs the review-only targeted check through the late-bound
 * duplicate detection service, announces queued groups once, and never
 * throws.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  buildContactDedupPort,
  setContactDedupChecker,
  type ContactDedupChecker,
} from '../../../../src/electron/initialization/contactDedupWiring';
import { logger } from '../../../../src/utils/logger';
import {
  createRecordingGraphChangePort,
  type RecordingGraphChangePort,
} from '../../../../src/services/kg/graphChange';
import { dedupCheckChangeId } from '../../../../src/shared/duplicateQueueChange';

function makeChecker(queued = 0): ContactDedupChecker & {
  checkContacts: ReturnType<typeof vi.fn>;
} {
  return {
    checkContacts: vi.fn(async () => ({
      success: true,
      data: {
        scanned: 1,
        queued,
        autoMerged: 0,
        skippedKeepSeparate: 0,
        truncatedCandidates: 0,
        cancelled: false,
      },
    })),
  };
}

describe('contactDedupWiring (DW-282)', () => {
  let port: RecordingGraphChangePort;

  beforeEach(() => {
    vi.clearAllMocks();
    port = createRecordingGraphChangePort();
  });

  afterEach(() => {
    setContactDedupChecker(null);
  });

  it('gives the port only to plugins that create contacts outside the facade', () => {
    expect(buildContactDedupPort('apple-contacts')).not.toBeNull();
    expect(buildContactDedupPort('outlook')).toBeNull();
    expect(buildContactDedupPort('gmail')).toBeNull();
  });

  it('runs the review-only targeted check through the checker set later', async () => {
    const dedupPort = buildContactDedupPort('apple-contacts', {
      graphChangePort: port,
    })!;
    const checker = makeChecker(0);
    setContactDedupChecker(checker);

    await dedupPort.checkNewContacts(['c-1', 'c-2']);

    expect(checker.checkContacts).toHaveBeenCalledWith(['c-1', 'c-2'], {
      autoMerge: false,
    });
    expect(port.changes).toEqual([]);
  });

  it('announces contacts once when the check queued a group', async () => {
    const dedupPort = buildContactDedupPort('apple-contacts', {
      graphChangePort: port,
      getChecker: () => makeChecker(2),
    })!;

    await dedupPort.checkNewContacts(['c-1']);

    expect(port.changes).toEqual([
      {
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: [dedupCheckChangeId('apple-contacts')],
      },
    ]);
  });

  it('is a no-op for an empty id list', async () => {
    const checker = makeChecker();
    const dedupPort = buildContactDedupPort('apple-contacts', {
      getChecker: () => checker,
    })!;

    await dedupPort.checkNewContacts([]);

    expect(checker.checkContacts).not.toHaveBeenCalled();
  });

  it('skips (logged) when duplicate detection is not initialized yet', async () => {
    const dedupPort = buildContactDedupPort('apple-contacts')!;

    await expect(dedupPort.checkNewContacts(['c-1'])).resolves.toBeUndefined();
    expect(logger.info).toHaveBeenCalledWith(
      'Contact duplicate check skipped: dedup not initialized',
      expect.objectContaining({ plugin: 'apple-contacts', contacts: 1 })
    );
  });

  it('logs and swallows an unsuccessful check result', async () => {
    const dedupPort = buildContactDedupPort('apple-contacts', {
      graphChangePort: port,
      getChecker: () => ({
        checkContacts: vi.fn(async () => ({
          success: false,
          error: 'not wired',
        })),
      }),
    })!;

    await expect(dedupPort.checkNewContacts(['c-1'])).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(
      'Contact duplicate check failed',
      expect.objectContaining({ error: 'not wired' })
    );
    expect(port.changes).toEqual([]);
  });

  it('never throws when the checker throws', async () => {
    const dedupPort = buildContactDedupPort('apple-contacts', {
      getChecker: () => ({
        checkContacts: vi.fn(async () => {
          throw new Error('matcher exploded');
        }),
      }),
    })!;

    await expect(dedupPort.checkNewContacts(['c-1'])).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(
      'Contact duplicate check failed',
      expect.objectContaining({ error: 'matcher exploded' })
    );
  });
});
