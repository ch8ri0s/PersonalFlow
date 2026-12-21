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
  MAX_PENDING_CONTACT_IDS,
  REKEY_CHUNK_SIZE,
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
    // Drain any ids a test left buffered (DW-305 module state), then unset.
    setContactDedupChecker(makeChecker());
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

  it('defers (logged) when duplicate detection is not initialized yet', async () => {
    const dedupPort = buildContactDedupPort('apple-contacts')!;

    await expect(dedupPort.checkNewContacts(['c-1'])).resolves.toBeUndefined();
    expect(logger.info).toHaveBeenCalledWith(
      'Contact duplicate check deferred: dedup not initialized',
      expect.objectContaining({
        plugin: 'apple-contacts',
        contacts: 1,
        buffered: 1,
        dropped: 0,
      })
    );
  });

  describe('startup gap (DW-305)', () => {
    it('checks ids received before the checker is set exactly once, when it is set', async () => {
      const dedupPort = buildContactDedupPort('apple-contacts', {
        graphChangePort: port,
      })!;

      // An Apple run finishes before ElectronAdapter sets the checker.
      await dedupPort.checkNewContacts(['c-1', 'c-2']);
      await dedupPort.checkNewContacts(['c-2', 'c-3']);

      const checker = makeChecker(1);
      setContactDedupChecker(checker);
      await vi.waitFor(() => expect(port.changes).toHaveLength(1));

      expect(checker.checkContacts).toHaveBeenCalledTimes(1);
      expect(checker.checkContacts).toHaveBeenCalledWith(
        ['c-1', 'c-2', 'c-3'],
        { autoMerge: false }
      );
      expect(port.changes[0].entity_ids).toEqual([
        dedupCheckChangeId('apple-contacts'),
      ]);

      // A later set (or re-set) never re-sends the flushed ids.
      setContactDedupChecker(checker);
      await Promise.resolve();
      expect(checker.checkContacts).toHaveBeenCalledTimes(1);
    });

    it('does not flush when the checker is set to null', async () => {
      const dedupPort = buildContactDedupPort('apple-contacts')!;
      await dedupPort.checkNewContacts(['c-1']);
      vi.mocked(logger.info).mockClear();

      setContactDedupChecker(null);
      await new Promise<void>((resolve) => setImmediate(resolve));
      // A flush with no checker would re-buffer and log the deferral again.
      expect(logger.info).not.toHaveBeenCalled();

      const checker = makeChecker();
      setContactDedupChecker(checker);
      await vi.waitFor(() =>
        expect(checker.checkContacts).toHaveBeenCalledTimes(1)
      );
      expect(checker.checkContacts).toHaveBeenCalledWith(['c-1'], {
        autoMerge: false,
      });
    });

    it('caps the buffer and logs the overflow', async () => {
      const dedupPort = buildContactDedupPort('apple-contacts')!;
      const ids = Array.from(
        { length: MAX_PENDING_CONTACT_IDS + 2 },
        (_, i) => `c-${i}`
      );

      await dedupPort.checkNewContacts(ids);

      expect(logger.info).toHaveBeenCalledWith(
        'Contact duplicate check deferred: dedup not initialized',
        expect.objectContaining({
          buffered: MAX_PENDING_CONTACT_IDS,
          dropped: 2,
        })
      );
      const checker = makeChecker();
      setContactDedupChecker(checker);
      await vi.waitFor(() =>
        expect(checker.checkContacts).toHaveBeenCalledTimes(1)
      );
      expect(checker.checkContacts.mock.calls[0][0]).toHaveLength(
        MAX_PENDING_CONTACT_IDS
      );
    });
  });

  describe('ids that get no duplicate check are still keyed', () => {
    function makeKeyService() {
      return {
        recomputeForEntity: vi.fn(() => true),
        removeForEntity: vi.fn(),
      };
    }

    it('keys the ids past the buffer cap', async () => {
      const keyService = makeKeyService();
      const dedupPort = buildContactDedupPort('apple-contacts', {
        blockingKeyService: keyService,
      })!;
      const ids = Array.from(
        { length: MAX_PENDING_CONTACT_IDS + 2 },
        (_, i) => `c-${i}`
      );

      await dedupPort.checkNewContacts(ids);

      expect(keyService.recomputeForEntity).toHaveBeenCalledTimes(2);
      expect(keyService.recomputeForEntity).toHaveBeenCalledWith(
        `c-${MAX_PENDING_CONTACT_IDS}`
      );
      expect(keyService.recomputeForEntity).toHaveBeenCalledWith(
        `c-${MAX_PENDING_CONTACT_IDS + 1}`
      );
    });

    it('keys the ids when the check returns an unsuccessful result', async () => {
      const keyService = makeKeyService();
      const dedupPort = buildContactDedupPort('apple-contacts', {
        blockingKeyService: keyService,
        getChecker: () => ({
          checkContacts: vi.fn(async () => ({
            success: false,
            error: 'not wired',
          })),
        }),
      })!;

      await dedupPort.checkNewContacts(['c-1', 'c-2']);

      expect(keyService.recomputeForEntity).toHaveBeenCalledWith('c-1');
      expect(keyService.recomputeForEntity).toHaveBeenCalledWith('c-2');
    });

    it('keys the ids when the check throws', async () => {
      const keyService = makeKeyService();
      const dedupPort = buildContactDedupPort('apple-contacts', {
        blockingKeyService: keyService,
        getChecker: () => ({
          checkContacts: vi.fn(async () => {
            throw new Error('matcher exploded');
          }),
        }),
      })!;

      await dedupPort.checkNewContacts(['c-1']);

      expect(keyService.recomputeForEntity).toHaveBeenCalledWith('c-1');
    });

    it('does not re-key ids a successful check covered', async () => {
      const keyService = makeKeyService();
      const dedupPort = buildContactDedupPort('apple-contacts', {
        blockingKeyService: keyService,
        getChecker: () => makeChecker(0),
      })!;

      await dedupPort.checkNewContacts(['c-1']);

      expect(keyService.recomputeForEntity).not.toHaveBeenCalled();
    });
  });

  it('a throwing announcement is logged on its own line, never as a failed check', async () => {
    const dedupPort = buildContactDedupPort('apple-contacts', {
      graphChangePort: {
        emit: () => {
          throw new Error('renderer gone');
        },
      },
      getChecker: () => makeChecker(1),
    })!;

    await expect(dedupPort.checkNewContacts(['c-1'])).resolves.toBeUndefined();

    expect(logger.warn).toHaveBeenCalledWith(
      'Contact duplicate check announcement failed',
      expect.objectContaining({ error: 'renderer gone' })
    );
    expect(logger.error).not.toHaveBeenCalled();
  });

  describe('rekeyContacts (DW-302)', () => {
    function makeRekeyer(current: Record<string, boolean>) {
      return {
        // DW-345: all-or-nothing batch, like the real service.
        recomputeForEntities: vi.fn((ids: readonly string[]) => {
          if (ids.includes('boom')) throw new Error('db locked');
          return {
            rekeyed: ids.filter((id) => current[id]),
            removed: ids.filter((id) => !current[id]),
          };
        }),
        recomputeForEntity: vi.fn((id: string) => {
          if (id === 'boom') throw new Error('db locked');
          return current[id] ?? false;
        }),
        removeForEntity: vi.fn(),
      };
    }

    it('re-keys every id without running a duplicate check', async () => {
      const rekeyer = makeRekeyer({ 'c-1': true, 'c-2': true });
      const checker = makeChecker();
      const dedupPort = buildContactDedupPort('apple-contacts', {
        getChecker: () => checker,
        blockingKeyService: rekeyer,
      })!;

      await dedupPort.rekeyContacts(['c-1', 'c-2']);

      expect(rekeyer.recomputeForEntities).toHaveBeenCalledWith(['c-1', 'c-2']);
      expect(rekeyer.recomputeForEntity).not.toHaveBeenCalled();
      expect(rekeyer.removeForEntity).not.toHaveBeenCalled();
      expect(checker.checkContacts).not.toHaveBeenCalled();
    });

    it('yields before re-keying, so a fire-and-forget caller is never held', async () => {
      const rekeyer = makeRekeyer({ 'c-1': true });
      const dedupPort = buildContactDedupPort('apple-contacts', {
        blockingKeyService: rekeyer,
      })!;

      const pending = dedupPort.rekeyContacts(['c-1']);
      expect(rekeyer.recomputeForEntities).not.toHaveBeenCalled();

      await pending;
      expect(rekeyer.recomputeForEntities).toHaveBeenCalledWith(['c-1']);
    });

    it('re-keys a large batch in chunks, yielding to the event loop between them', async () => {
      const calls: string[] = [];
      const rekeyer = {
        recomputeForEntities: vi.fn((chunk: readonly string[]) => {
          calls.push(...chunk);
          return { rekeyed: [...chunk], removed: [] };
        }),
        recomputeForEntity: vi.fn(() => true),
        removeForEntity: vi.fn(),
      };
      const dedupPort = buildContactDedupPort('apple-contacts', {
        blockingKeyService: rekeyer,
      })!;
      const ids = Array.from(
        { length: REKEY_CHUNK_SIZE * 2 + 1 },
        (_, i) => `c-${i}`
      );

      const pending = dedupPort.rekeyContacts(ids);
      await new Promise<void>((resolve) => setImmediate(resolve));
      // One turn later only the first chunk has run.
      expect(calls).toHaveLength(REKEY_CHUNK_SIZE);
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(calls).toHaveLength(REKEY_CHUNK_SIZE * 2);

      await pending;
      expect(calls).toHaveLength(ids.length);
    });

    it('isolates each id: one failure does not drop the others', async () => {
      const rekeyer = makeRekeyer({ 'c-1': true, 'c-2': true });
      const dedupPort = buildContactDedupPort('apple-contacts', {
        blockingKeyService: rekeyer,
      })!;

      await expect(
        dedupPort.rekeyContacts(['c-1', 'boom', 'c-2'])
      ).resolves.toBeUndefined();

      expect(rekeyer.recomputeForEntity).toHaveBeenCalledWith('c-2');
      expect(logger.warn).toHaveBeenCalledWith(
        'contactDedup.rekeyContacts(apple-contacts): blocking-key re-key failed',
        expect.objectContaining({ entityId: 'boom', error: 'db locked' })
      );
      expect(logger.info).toHaveBeenCalledWith(
        'Contact re-key finished',
        expect.objectContaining({ contacts: 3, rekeyed: 2 })
      );
    });

    it('removes the key row of an id that is no longer a current contact', async () => {
      const rekeyer = makeRekeyer({});
      const dedupPort = buildContactDedupPort('apple-contacts', {
        blockingKeyService: rekeyer,
      })!;

      await dedupPort.rekeyContacts(['gone']);

      // DW-345: the batch removes the key rows of no-longer-current ids.
      expect(rekeyer.recomputeForEntities).toHaveBeenCalledWith(['gone']);
      expect(rekeyer.recomputeForEntities.mock.results[0].value).toEqual({
        rekeyed: [],
        removed: ['gone'],
      });
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('removes the key row of a no-longer-current id on the per-contact fallback', async () => {
      const rekeyer = makeRekeyer({ 'c-1': true });
      const dedupPort = buildContactDedupPort('apple-contacts', {
        blockingKeyService: rekeyer,
      })!;

      // 'boom' makes the batch throw, so every id is retried on its own.
      await dedupPort.rekeyContacts(['c-1', 'boom', 'gone']);

      expect(rekeyer.removeForEntity).toHaveBeenCalledWith('gone');
      expect(rekeyer.removeForEntity).not.toHaveBeenCalledWith('c-1');
    });

    it('is a no-op for an empty list and skips (logged) without a key service', async () => {
      const rekeyer = makeRekeyer({});
      const withService = buildContactDedupPort('apple-contacts', {
        blockingKeyService: rekeyer,
      })!;
      await withService.rekeyContacts([]);
      expect(rekeyer.recomputeForEntities).not.toHaveBeenCalled();
      expect(rekeyer.recomputeForEntity).not.toHaveBeenCalled();

      const withoutService = buildContactDedupPort('apple-contacts')!;
      await expect(
        withoutService.rekeyContacts(['c-1'])
      ).resolves.toBeUndefined();
      expect(logger.info).toHaveBeenCalledWith(
        'Contact re-key skipped: no blocking-key service',
        expect.objectContaining({ plugin: 'apple-contacts', contacts: 1 })
      );
    });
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
