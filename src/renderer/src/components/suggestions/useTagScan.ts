// SPDX-License-Identifier: EUPL-1.2
/**
 * useTagScan — triggers the Epic 46 email/calendar tag-extraction workflow
 * (`kg:workflow:runEmailTagExtraction`) and surfaces the outcome via toast.
 */
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../hooks/app/useToast';
import { workflowContactClient } from '../../ipc/clients';

interface TagScanStats {
  total?: { suggestionsCreated?: number };
}

export function useTagScan(onComplete: () => void) {
  const { t } = useTranslation();
  const toast = useToast();
  const [isScanning, setIsScanning] = React.useState(false);

  const scan = React.useCallback(async () => {
    setIsScanning(true);
    try {
      const result = await workflowContactClient.runEmailTagExtraction();
      if (!result?.success) {
        toast.error(t('suggestions.scanTagsFailed'));
        return;
      }
      const created =
        (result.data as TagScanStats | undefined)?.total?.suggestionsCreated ??
        0;
      if (created > 0) {
        toast.success(t('suggestions.scanTagsComplete', { count: created }));
      } else {
        toast.info(t('suggestions.scanTagsNone'));
      }
      onComplete();
    } catch {
      toast.error(t('suggestions.scanTagsFailed'));
    } finally {
      setIsScanning(false);
    }
  }, [onComplete, t, toast]);

  return { isScanning, scan };
}
