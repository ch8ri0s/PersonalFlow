// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.3 — whether the user knows this contact personally ("I know
 * them"), read from the database and switched through the relationship
 * facade. The facade announces both endpoints on `kg:change`;
 * `useRecordChangeRefresh` rereads when a change touches this contact, so
 * the header stays current when another window switches it.
 *
 * A switch shows its new state at once; a failed write puts the previous
 * state back and reports `false`. A save is tied to its contact: once the
 * page shows another contact, a settling save changes nothing on screen.
 * A `kg:change` refresh that fires while this contact's save is in flight
 * is held back and reread once the save settles, so it never overwrites the
 * switch the user just moved.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { kgRelationClient } from '../../../ipc/clients';
import { useRecordChangeRefresh } from '../../../hooks/domain/useRecordChangeRefresh';

export interface UseKnownPersonallyResult {
  /** The stored state; null while loading or after a failed read. */
  known: boolean | null;
  /** The last read failed (not merely loading): the state is unknown. */
  loadFailed: boolean;
  /** A switch is being saved for this contact. */
  saving: boolean;
  /** Switch on or off; resolves false when the write failed. */
  setKnown: (next: boolean) => Promise<boolean>;
}

interface KnownState {
  /** The contact the state belongs to: another contact's is never shown. */
  contactId: string;
  known: boolean | null;
  /** The read that produced this state failed. */
  failed: boolean;
}

export function useKnownPersonally(
  contactId: string
): UseKnownPersonallyResult {
  const [state, setState] = useState<KnownState | null>(null);
  const [savingFor, setSavingFor] = useState<string | null>(null);
  const seq = useRef(0);
  const shown = useRef(contactId);
  shown.current = contactId;
  /** The contact whose save is in flight, and one held back for after it. */
  const inFlight = useRef<string | null>(null);
  const heldBack = useRef<string | null>(null);

  const refetch = useCallback(async () => {
    const mine = ++seq.current;
    let known: boolean | null = null;
    try {
      const result = await kgRelationClient.getKnownPersonally({ contactId });
      if (result.success && typeof result.data?.knownPersonally === 'boolean') {
        known = result.data.knownPersonally;
      }
    } catch {
      known = null;
    }
    if (mine === seq.current) {
      setState({ contactId, known, failed: known === null });
    }
  }, [contactId]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  useRecordChangeRefresh('contact', contactId, () => {
    if (inFlight.current === contactId) {
      heldBack.current = contactId;
      return;
    }
    void refetch();
  });

  const mine = state?.contactId === contactId ? state : null;
  const current = mine?.known ?? null;

  const setKnown = useCallback(
    async (next: boolean): Promise<boolean> => {
      const previous = current;
      // A newer read must not overwrite the switch the user just moved.
      seq.current++;
      inFlight.current = contactId;
      setState({ contactId, known: next, failed: false });
      setSavingFor(contactId);
      let ok = false;
      try {
        const result = await kgRelationClient.setKnownPersonally({
          contactId,
          known: next,
        });
        ok = result.success;
      } catch {
        ok = false;
      }
      if (inFlight.current === contactId) inFlight.current = null;
      setSavingFor((prev) => (prev === contactId ? null : prev));
      // Another contact is shown now: leave its state alone.
      if (shown.current !== contactId) return ok;
      if (!ok) setState({ contactId, known: previous, failed: false });
      if (heldBack.current === contactId) {
        heldBack.current = null;
        void refetch();
      }
      return ok;
    },
    [contactId, current, refetch]
  );

  return {
    known: current,
    loadFailed: mine?.failed === true,
    saving: savingFor === contactId,
    setKnown,
  };
}
