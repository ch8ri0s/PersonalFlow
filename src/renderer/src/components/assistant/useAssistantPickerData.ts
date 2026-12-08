// SPDX-License-Identifier: EUPL-1.2
/**
 * The assistant picker's data (Story 92.4): the host table rows for this
 * platform (`kg:settings:listAssistants`) and the assistants' grants (read
 * through `useAgentHostGrants`; this hook never calls its writers).
 *
 * A failed row read leaves `rows` empty, so only "Other assistant" shows; a
 * failed grant read leaves `grants` empty, so no entry is Connected.
 */
import { useEffect, useState } from 'react';
import { settingsClient } from '../../ipc/clients';
import type { AssistantPickerRow } from '../../ipc/operations';
import { useAgentHostGrants } from '../../hooks/privacy/useAgentHostGrants';
import type { AssistantGrantLike } from './assistantEntries';

export interface AssistantPickerData {
  rows: AssistantPickerRow[];
  grants: AssistantGrantLike[];
  /** True until both the row and the grant reads settle (success or failure). */
  isLoading: boolean;
}

const NO_GRANTS: AssistantGrantLike[] = [];

export function useAssistantPickerData(): AssistantPickerData {
  const [rows, setRows] = useState<AssistantPickerRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const { grants, status } = useAgentHostGrants(null);

  useEffect(() => {
    let isMounted = true;
    void (async () => {
      try {
        const result = await settingsClient.listAssistants();
        if (isMounted && result?.success && Array.isArray(result.data)) {
          setRows(result.data);
        }
      } catch {
        // Rows stay empty: the picker still offers "Other assistant".
      } finally {
        if (isMounted) setIsLoading(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  // Wait for the grants too, so a Connected entry never shows as Supported
  // (and routes to `confirm`) for a moment. A failed grant read settles.
  return {
    rows,
    grants: status === 'ready' ? grants : NO_GRANTS,
    isLoading: isLoading || status === 'loading',
  };
}
