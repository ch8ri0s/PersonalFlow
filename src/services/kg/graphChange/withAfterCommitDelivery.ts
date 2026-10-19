// SPDX-License-Identifier: EUPL-1.2
/**
 * Wrap an outward port so emissions inside a `TransactionManager` scope wait
 * for the outermost COMMIT and vanish on ROLLBACK (AD-28; Story 80.1).
 * Outside any scope the wrapped port receives the change synchronously.
 */
import type { GraphChangePort } from './GraphChangePort';
import { bufferInCurrentScope, deliverSafely } from './graphChangeScope';

export function withAfterCommitDelivery(
  target: GraphChangePort
): GraphChangePort {
  return {
    emit(change) {
      if (bufferInCurrentScope(target, change)) return;
      deliverSafely(target, change);
    },
  };
}
