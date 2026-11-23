// SPDX-License-Identifier: EUPL-1.2
/**
 * One sequenced consent + seal snapshot for the Integrations status cards
 * (Epic 62 retro finding 7b).
 *
 * The cards' block reason reads the consent rows AND the backfill seal
 * together, so the two must come from the same request. Committing them as
 * separate states let a card render a mixed-time pair: a new seal beside old
 * rows reads an absent record on a sealed store as `CONSENT_REQUIRED` when
 * both real endpoints allow. `refresh` therefore commits both reads once,
 * and only while it is still the latest request; nothing commits after
 * unmount.
 *
 * Within one request the seal is read BEFORE the consent rows, the order the
 * main-process gates use. The startup backfill writes its grandfathered
 * grants first and the seal last, so a seal read as sealed guarantees the
 * later consent read sees those grants. Parallel reads could straddle the
 * backfill and pair a pre-grant (absent) row with the post-seal seal: the
 * same false `CONSENT_REQUIRED`, from one request instead of two.
 *
 * A failed or malformed read of either store makes the whole snapshot
 * `readFailed`. It never keeps a value from an older request: a failed seal
 * read reports `sealPresent: false`, never the previous seal. Consent policy
 * stays in `classifyConsentAccess` (via `deriveConsentBlockReason`), and both
 * reads go through the strict decoders.
 *
 * `loaded` is false until the first refresh commits (success or `readFailed`):
 * the empty initial snapshot is "not read yet", never a clean read, so a card
 * must not stamp a consent decision from it (DW-251). The hook reads on mount,
 * so a withdrawn consent shows as soon as that first read commits, without
 * waiting for any status loader.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { settingsClient } from '../../ipc/clients';
import { readConsentRows, type IntegrationConsent } from '../useConsent';
import {
  CONSENT_BACKFILL_SEAL_KEY,
  decodeConsentSeal,
  type ConsentSealState,
} from '../../../../services/kg/privacy/consentInterlock';

/** The consent inputs every consent-gated status card is stamped from. */
export interface ConsentStatusSnapshot {
  consents: IntegrationConsent[];
  sealPresent: boolean;
  readFailed: boolean;
  /** True once any refresh has committed; false for the initial snapshot. */
  loaded: boolean;
}

export interface UseConsentStatusSnapshotReturn {
  /** Changes identity only when a refresh commits. */
  snapshot: ConsentStatusSnapshot;
  refresh: () => Promise<void>;
}

const INITIAL_SNAPSHOT: ConsentStatusSnapshot = {
  consents: [],
  sealPresent: false,
  readFailed: false,
  loaded: false,
};

/** Read the backfill seal. Never throws: a rejected read is `unavailable`. */
async function readConsentSealState(): Promise<ConsentSealState> {
  try {
    return decodeConsentSeal(
      await settingsClient.get({ key: CONSENT_BACKFILL_SEAL_KEY })
    );
  } catch {
    return 'unavailable';
  }
}

export function useConsentStatusSnapshot(): UseConsentStatusSnapshotReturn {
  const [snapshot, setSnapshot] =
    useState<ConsentStatusSnapshot>(INITIAL_SNAPSHOT);
  const requestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
    };
  }, []);

  const refresh = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    // Sequential on purpose: seal first, then consent (see the module doc).
    const seal = await readConsentSealState();
    const rows = await readConsentRows();
    if (requestId !== requestIdRef.current) return;
    setSnapshot({
      consents: rows.consents,
      sealPresent: seal === 'sealed',
      readFailed: rows.error !== null || seal === 'unavailable',
      loaded: true,
    });
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { snapshot, refresh };
}
