// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11.2: tiny in-process port announcing "a contact_interactions row was
 * inserted or removed for <contactId>" (DW-54: removal of a cancelled
 * meeting's rows fires it too, under the historical `Inserted` name).
 *
 * `ContactInteractionRepository` is constructed in several places (repository
 * manager, handlers, the calendar plugin), so the relationship-score scheduler
 * cannot be handed to each one. A module-level listener set is the one seam all
 * instances share. It fires BEFORE any enclosing transaction commits; the
 * scheduler's 30 s debounce is what makes that safe (the recompute runs long
 * after the commit). Listeners are isolated: one that throws never fails the
 * write.
 */
export type ContactInteractionListener = (contactId: string) => void;

const listeners = new Set<ContactInteractionListener>();

/** Subscribe; returns the unsubscribe function. */
export function onContactInteractionInserted(
  listener: ContactInteractionListener
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitContactInteractionInserted(contactId: string): void {
  for (const listener of listeners) {
    try {
      listener(contactId);
    } catch {
      // A misbehaving listener must not break the write path.
    }
  }
}
