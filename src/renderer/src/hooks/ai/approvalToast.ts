// SPDX-License-Identifier: EUPL-1.2
/**
 * The toast an approved suggestion shows, split out of `useSuggestions.ts`
 * (at its size limit). Story 95.7: an accepted relation proposal says the
 * link was added; one whose fact was already recorded says so, worded like
 * the 95.2 notice ("Already recorded: Ben Ortiz manages Ana Ruiz.").
 */
import {
  describeDuplicateRelation,
  readDuplicateRelation,
} from '../../utils/duplicateRelation';

type Translate = (key: string, options?: Record<string, unknown>) => string;

interface ApprovalToaster {
  success: (title: string, options?: { description?: string }) => unknown;
  info: (title: string, options?: { description?: string }) => unknown;
}

export interface ApprovedData {
  suggestion?: { suggestionType?: string };
  duplicate?: unknown;
}

export function showApprovalToast(
  toast: ApprovalToaster,
  translate: { t: Translate; ts: Translate },
  data: ApprovedData
): void {
  const { t, ts } = translate;
  const duplicate = readDuplicateRelation(data.duplicate);
  if (duplicate) {
    toast.info(ts('relation.acceptedDuplicate'), {
      description: describeDuplicateRelation(t, duplicate),
    });
    return;
  }
  if (data.suggestion?.suggestionType === 'new_relation') {
    toast.success(ts('relation.acceptSuccess'), {
      description: ts('relation.acceptDescription'),
    });
    return;
  }
  toast.success(ts('approveSuccess'), {
    description: ts('approveDescription'),
  });
}
