// SPDX-License-Identifier: EUPL-1.2
/**
 * NodeDetailMemberList — the clickable member list inside a Company or Tag
 * detail card (Story 61.4).
 *
 * Extracted rather than inlined: `NodeDetailOverlay.tsx` sits at ~391 code
 * lines against `check:components`' 400-line warning threshold, and its JSX
 * depth cap is 6.
 *
 * Activating a member hops focus to that contact through the canvas's own
 * click path, so the animation, dimming and panel behaviour are identical to
 * clicking the node itself. A member the IPC list returned but the graph never
 * added (the relation query caps at 50, expansion caps neighbors at 20) is
 * flagged and does nothing — the same treatment as a not-in-view search hit.
 */

import React, { useMemo } from 'react';
import { Users } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { annotateSearchResults } from '../../components/RelationshipGraph/graphSearchVisibility';

/** A contact reachable from the focused Company (`works_at`) or Tag (`tagged_with`). */
export interface ContactSummary {
  id: string;
  firstName?: string;
  lastName?: string;
}

export interface NodeDetailMemberListProps {
  members: ContactSummary[];
  /** Hop focus to a member. Absent in shells that do not own a canvas. */
  onFocusMember?: (contactId: string) => void;
  /** Post-`nodeReducer` visibility probe; absent means "do not flag". */
  isMemberVisible?: (contactId: string) => boolean;
  /** Re-render signal for the ref-pulled probe. */
  graphRevision?: number;
}

/** Display name, falling back to the id-free "unknown" label. */
function memberName(member: ContactSummary, fallback: string): string {
  const name = `${member.firstName ?? ''} ${member.lastName ?? ''}`.trim();
  return name === '' ? fallback : name;
}

export const NodeDetailMemberList: React.FC<NodeDetailMemberListProps> = ({
  members,
  onFocusMember,
  isMemberVisible,
  graphRevision = 0,
}) => {
  const { tGraphMode } = useTranslation();

  const annotated = useMemo(
    () => annotateSearchResults(members, isMemberVisible),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [members, isMemberVisible, graphRevision]
  );

  const notInViewLabel = tGraphMode('search.notInView');
  const notInViewHint = tGraphMode('search.notInViewHint');
  const unknownLabel = tGraphMode('nodeDetail.members.unknown');

  return (
    <div
      className="px-3 py-2 border-t border-border"
      data-testid="node-detail-member-list"
    >
      <h4 className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground mb-1">
        <Users size={12} />
        {tGraphMode('nodeDetail.members.title', { count: members.length })}
      </h4>

      {annotated.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {tGraphMode('nodeDetail.members.empty')}
        </p>
      ) : (
        <ul className="space-y-0.5 max-h-40 overflow-y-auto">
          {annotated.map((member) => (
            <li key={member.id}>
              <button
                type="button"
                onClick={() => onFocusMember?.(member.id)}
                className="w-full flex items-center justify-between gap-2 text-left text-xs px-1.5 py-1 rounded-sm hover:bg-muted focus:ring-ring"
                data-testid={`node-detail-member-${member.id}`}
              >
                <span className="truncate text-foreground">
                  {memberName(member, unknownLabel)}
                </span>
                {member.notInThisView && (
                  <span
                    className="text-[10px] text-muted-foreground border border-border rounded-full px-1.5 shrink-0"
                    aria-label={notInViewHint}
                    data-testid={`node-detail-member-not-in-view-${member.id}`}
                  >
                    {notInViewLabel}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default NodeDetailMemberList;
