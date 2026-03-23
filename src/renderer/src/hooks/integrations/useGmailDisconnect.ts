// SPDX-License-Identifier: EUPL-1.2
/**
 * useGmailDisconnect - Thin wrapper around useDataSourceDisconnect('gmail')
 * Story 5.10 Task 3.6: Gmail disconnect hook delegating to generic hook.
 *
 * Preserves the original UseGmailDisconnectReturn interface for backward compat.
 */

import { useDataSourceDisconnect } from './useDataSourceDisconnect';
import type { UseDataSourceDisconnectReturn } from './useDataSourceDisconnect';

export type UseGmailDisconnectReturn = UseDataSourceDisconnectReturn;

export function useGmailDisconnect(options?: {
  onDisconnected?: () => void;
}): UseGmailDisconnectReturn {
  return useDataSourceDisconnect('gmail', options);
}
