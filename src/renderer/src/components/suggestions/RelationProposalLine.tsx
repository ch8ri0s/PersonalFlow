// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.7 — the body of a `new_relation` suggestion card: a person
 * relation an assistant proposed with `link-contacts`.
 *
 * Reads "{A} {type wording from A's side} {B}" (`relationTypes.<type>.from`,
 * the 95.2 wording), both names linking to the profile — a name not loaded
 * (or a contact since deleted) shows "Unnamed" as plain text, never a link
 * to a missing profile — then the assistant's context. The card's
 * `SuggestionSourceLine` says which assistant sent it.
 * States: pending (no extra line), accepted, dismissed, and accepted while
 * already recorded — a no-op, worded like the 95.2 duplicate notice.
 *
 * The payload arrives camelCased through the typed client; snake_case is
 * read too (tests, older rows).
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  isPersonRelationType,
  personRelationLabelKey,
} from '../../../../shared/relations/personRelationTypes';
import { useRecordLabels } from '../../hooks/domain/useRecordLabels';
import {
  describeDuplicateRelation,
  readDuplicateRelation,
} from '../../utils/duplicateRelation';
import type { Suggestion } from '../../hooks/ai/useSuggestions';

function pick(
  payload: Record<string, unknown>,
  camel: string,
  snake: string
): unknown {
  return payload[camel] ?? payload[snake];
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** The proposal in a `new_relation` payload, or null when malformed. */
export function readRelationProposal(payload: Record<string, unknown>): {
  fromId: string;
  toId: string;
  relationType: Parameters<typeof personRelationLabelKey>[0];
  context: string | null;
} | null {
  const fromId = text(pick(payload, 'fromId', 'from_id'));
  const toId = text(pick(payload, 'toId', 'to_id'));
  const relationType = pick(payload, 'relationType', 'relation_type');
  if (!fromId || !toId || !isPersonRelationType(relationType)) return null;
  return {
    fromId,
    toId,
    relationType,
    context: text(payload.context),
  };
}

/** The contact's name as a profile link, or plain "Unnamed" when unknown. */
const ContactName = ({
  id,
  name,
  unnamed,
}: {
  id: string;
  name: string | undefined;
  unnamed: string;
}) =>
  name ? (
    <Link
      to={`/contacts/${id}`}
      className="font-medium text-primary hover:underline"
    >
      {name}
    </Link>
  ) : (
    <span className="font-medium">{unnamed}</span>
  );

/** The accepted / dismissed / no-op line under the proposal, or null. */
function useOutcomeLine(suggestion: Suggestion): string | null {
  const { t } = useTranslation();
  if (suggestion.status === 'dismissed')
    return t('suggestions.relation.dismissed');
  if (suggestion.status !== 'approved') return null;
  const duplicate = readDuplicateRelation(
    pick(suggestion.payload, 'acceptedAsDuplicate', 'accepted_as_duplicate')
  );
  return duplicate
    ? `${t('suggestions.relation.acceptedNoop')} ${describeDuplicateRelation(t, duplicate)}`
    : t('suggestions.relation.accepted');
}

export interface RelationProposalLineProps {
  suggestion: Suggestion;
}

export const RelationProposalLine = ({
  suggestion,
}: RelationProposalLineProps) => {
  const { t } = useTranslation();
  const proposal = readRelationProposal(suggestion.payload);
  const labels = useRecordLabels(
    proposal ? [proposal.fromId, proposal.toId] : []
  );
  const outcome = useOutcomeLine(suggestion);
  if (!proposal) return null;

  const unnamed = t('contacts.relationships.unnamed');
  const nameOf = (id: string) => labels.get(id)?.name || undefined;
  return (
    <div className="space-y-1" data-testid="relation-proposal">
      <p className="text-sm">
        <ContactName
          id={proposal.fromId}
          name={nameOf(proposal.fromId)}
          unnamed={unnamed}
        />{' '}
        <span>{t(personRelationLabelKey(proposal.relationType, 'from'))}</span>{' '}
        <ContactName
          id={proposal.toId}
          name={nameOf(proposal.toId)}
          unnamed={unnamed}
        />
      </p>
      {proposal.context && (
        <p className="text-sm text-muted-foreground">
          {t('suggestions.relation.context', { context: proposal.context })}
        </p>
      )}
      {outcome && (
        <p
          className="text-sm text-muted-foreground"
          data-testid="relation-proposal-outcome"
        >
          {outcome}
        </p>
      )}
    </div>
  );
};
