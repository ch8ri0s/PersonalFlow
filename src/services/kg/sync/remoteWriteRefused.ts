// SPDX-License-Identifier: EUPL-1.2
/**
 * Provider-neutral "the connector refused this remote write" signal.
 *
 * A connector's `canWriteRemote()` lets the engine defer a write up front
 * (DW-160), but a gated write port re-checks on its own, and the gate can flip
 * between the two reads (a write-back toggle or a consent revocation landing
 * mid-run). A port that refuses at that point throws an error carrying this
 * marker, and `SyncEngine` counts it as a deferral — never a per-item failure,
 * so a refusal can never grow a failure streak or quarantine an item.
 *
 * @module sync/remoteWriteRefused
 */

export class RemoteWriteRefusedError extends Error {
  /** Duck-typed marker, so the check survives a re-wrapped error class. */
  readonly remoteWriteRefused = true as const;

  constructor(message: string) {
    super(message);
    this.name = 'RemoteWriteRefusedError';
  }
}

/** True for a {@link RemoteWriteRefusedError} or any error carrying its marker. */
export function isRemoteWriteRefusedError(error: unknown): boolean {
  return (
    error instanceof RemoteWriteRefusedError ||
    (typeof error === 'object' &&
      error !== null &&
      (error as { remoteWriteRefused?: unknown }).remoteWriteRefused === true)
  );
}
