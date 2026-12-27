// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.2 — the person relations of one contact, for the profile's
 * Relationships card, plus the three writes the card offers (add, end,
 * delete). Every write goes through the relationship facade, which announces
 * both endpoints on `kg:change`; `useRecordChangeRefresh` refetches this
 * contact's list when a change touches it, so the other profile refreshes
 * too. A write also refetches here at once, failed or not (a failed End or
 * Delete usually means the row changed elsewhere).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { kgRelationClient } from '../../../ipc/clients';
import type {
  ContactPersonRelation,
  DuplicateRelationRefusal,
} from '../../../ipc/operations/relationOperations';
import {
  DUPLICATE_RELATION_CODE,
  isPersonRelationType,
  type PersonRelationType,
} from '../../../../../shared/relations/personRelationTypes';
import { useRecordChangeRefresh } from '../../../hooks/domain/useRecordChangeRefresh';

/** An End or Delete outcome; a failure is shown with a translated message. */
export interface RelationWriteResult {
  ok: boolean;
}

/**
 * An Add outcome. A duplicate refusal carries the stored relation, so the
 * dialog words it (en/fr); any other failure is shown with a translated
 * message (service text is English or raw).
 */
export type AddRelationResult =
  { ok: true } | { ok: false; duplicate: DuplicateRelationRefusal | null };

export interface UseContactRelationshipsResult {
  /** Current relations, newest first. */
  current: ContactPersonRelation[];
  /** Ended relations ("Past"), newest first. */
  past: ContactPersonRelation[];
  loading: boolean;
  /** True when the last read failed. */
  loadFailed: boolean;
  addRelation: (
    otherContactId: string,
    relationType: PersonRelationType
  ) => Promise<AddRelationResult>;
  endRelation: (relationId: string) => Promise<RelationWriteResult>;
  deleteRelation: (relationId: string) => Promise<RelationWriteResult>;
}

interface ListState {
  /** The contact the rows belong to: rows of another contact are never shown. */
  contactId: string;
  rows: ContactPersonRelation[];
  loadFailed: boolean;
}

interface WriteOutcome {
  success: boolean;
  error?: unknown;
  code?: string;
  details?: unknown;
}

/** The stored relation of a duplicate refusal, or null for any other failure. */
function duplicateOf(result: WriteOutcome): DuplicateRelationRefusal | null {
  const raw = result.details;
  if (result.code !== DUPLICATE_RELATION_CODE) return null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;
  const isNameOrNull = (v: unknown) => typeof v === 'string' || v === null;
  const valid =
    typeof d.fromEntityId === 'string' &&
    typeof d.toEntityId === 'string' &&
    isNameOrNull(d.fromName) &&
    isNameOrNull(d.toName) &&
    isPersonRelationType(d.relationType) &&
    typeof d.isEnded === 'boolean';
  return valid ? (d as unknown as DuplicateRelationRefusal) : null;
}

export function useContactRelationships(
  contactId: string
): UseContactRelationshipsResult {
  const [state, setState] = useState<ListState | null>(null);
  const seq = useRef(0);

  const refetch = useCallback(async () => {
    const mine = ++seq.current;
    let next: ListState;
    try {
      const result = await kgRelationClient.listForContact({ contactId });
      next =
        result.success && Array.isArray(result.data)
          ? { contactId, rows: result.data, loadFailed: false }
          : { contactId, rows: [], loadFailed: true };
    } catch {
      next = { contactId, rows: [], loadFailed: true };
    }
    if (mine === seq.current) setState(next);
  }, [contactId]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  useRecordChangeRefresh('contact', contactId, () => {
    void refetch();
  });

  /** Runs a write, then refetches. Returns the failed result, if any. */
  const write = useCallback(
    async (
      run: () => Promise<WriteOutcome>
    ): Promise<{ ok: true } | { ok: false; result: WriteOutcome | null }> => {
      let failed: WriteOutcome | null = null;
      let ok = false;
      try {
        const result = await run();
        ok = result.success;
        if (!ok) failed = result;
      } catch {
        failed = null;
      }
      void refetch();
      return ok ? { ok: true } : { ok: false, result: failed };
    },
    [refetch]
  );

  const addRelation = useCallback(
    async (
      otherContactId: string,
      relationType: PersonRelationType
    ): Promise<AddRelationResult> => {
      const outcome = await write(() =>
        kgRelationClient.create({
          fromEntityId: contactId,
          toEntityId: otherContactId,
          relationType,
        })
      );
      if (outcome.ok) return outcome;
      return {
        ok: false,
        duplicate: outcome.result ? duplicateOf(outcome.result) : null,
      };
    },
    [contactId, write]
  );

  const endRelation = useCallback(
    async (relationId: string): Promise<RelationWriteResult> => ({
      ok: (await write(() => kgRelationClient.end({ id: relationId }))).ok,
    }),
    [write]
  );

  const deleteRelation = useCallback(
    async (relationId: string): Promise<RelationWriteResult> => ({
      ok: (await write(() => kgRelationClient.delete({ id: relationId }))).ok,
    }),
    [write]
  );

  const mine = state?.contactId === contactId ? state : null;
  const rows = mine?.rows ?? [];
  return {
    current: rows.filter((row) => row.isCurrent),
    past: rows.filter((row) => !row.isCurrent),
    loading: mine === null,
    loadFailed: mine?.loadFailed ?? false,
    addRelation,
    endRelation,
    deleteRelation,
  };
}
