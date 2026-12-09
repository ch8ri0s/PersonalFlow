// SPDX-License-Identifier: EUPL-1.2
/**
 * Chat message builder utilities.
 * Pure functions that construct ChatMessageData from backend responses.
 * Extracted from useChatMessages to keep the hook within lint limits.
 */
import type { TFunction } from 'i18next';

// -- Types --

export interface PreviewCardData {
  action: 'create' | 'link' | 'clarify';
  fields: {
    firstName?: string;
    lastName?: string;
    title?: string;
    company?: string;
    email?: string;
    phone?: string;
  };
  existingEntityId?: string;
  suggestionId?: string;
  clarificationPrompt?: string;
}

export interface TagProposalUI {
  name: string;
  action: 'apply-existing' | 'create-new';
  existingEntityId?: string;
}

export interface BatchPreviewData {
  contacts: PreviewCardData[];
  tags: TagProposalUI[];
  eventTitle?: string;
  eventDate: string;
}

export interface EnrichmentFieldUpdateUI {
  field: string;
  currentValue?: string;
  proposedValue: string;
}

export interface EnrichmentRelationProposalUI {
  relationType: string;
  targetEntityType: string;
  targetEntityName: string;
  targetEntityId?: string;
  action: 'create-relation' | 'update-relation';
}

export interface EnrichmentPreviewData {
  enrichmentId: string;
  targetEntityId: string;
  targetEntityName?: string;
  updates: EnrichmentFieldUpdateUI[];
  relations: EnrichmentRelationProposalUI[];
}

/** A single entity result from an NL query (camelCase for renderer) */
export interface QueryResultItemUI {
  entityId: string;
  name: string;
  entityType: 'Contact' | 'Company' | 'Note' | 'Tag';
  properties: Record<string, unknown>;
  score?: number;
}

/** Full NL query result payload for chat messages */
export interface QueryResultData {
  results: QueryResultItemUI[];
  total: number;
}

export interface ChatMessageData {
  id: string;
  type:
    | 'user'
    | 'assistant'
    | 'preview-card'
    | 'batch-preview-card'
    | 'enrichment-preview-card'
    | 'query-result';
  content: string;
  timestamp: Date;
  suggestions?: string[];
  previewData?: PreviewCardData;
  batchPreviewData?: BatchPreviewData;
  enrichmentPreviewData?: EnrichmentPreviewData;
  queryResultData?: QueryResultData;
  /**
   * Story 91.4: set on the generic failure reply only, so the send path can
   * swap it for the local-AI-not-ready line. Never persisted.
   */
  failed?: true;
  /**
   * Story 91.7: set on extraction replies after which the sent text goes back
   * into the (empty) input box — a failure, a clarify reply or an over-cap
   * refusal. Never persisted.
   */
  keepInput?: 'error' | 'clarify' | 'too_long';
}

// -- Builder functions --

/** Create an assistant message object */
export function assistantMsg(id: string, content: string): ChatMessageData {
  return { id, type: 'assistant', content, timestamp: new Date() };
}

/** Build a clarify assistant message from extraction data */
export function buildClarifyMessage(
  data: Record<string, any>,
  t: TFunction
): ChatMessageData {
  return {
    id: `assist-${Date.now()}`,
    type: 'assistant',
    content:
      data.clarificationPrompt ||
      data.clarification_prompt ||
      t('chat.clarifyDefault', {
        defaultValue:
          'I could not extract enough information. Please include a name, email, or company.',
      }),
    timestamp: new Date(),
  };
}

/** Build a preview-card message from extraction data */
export function buildPreviewMessage(
  data: Record<string, any>
): ChatMessageData {
  return {
    id: `preview-${Date.now()}`,
    type: 'preview-card',
    content: '',
    timestamp: new Date(),
    previewData: {
      action: data.action,
      fields: {
        firstName: data.fields.firstName || data.fields.first_name,
        lastName: data.fields.lastName || data.fields.last_name,
        title: data.fields.title,
        company: data.fields.company,
        email: data.fields.email,
        phone: data.fields.phone,
      },
      existingEntityId: data.existingEntityId || data.existing_entity_id,
      suggestionId: data.suggestionId || data.suggestion_id,
      clarificationPrompt:
        data.clarificationPrompt || data.clarification_prompt,
    },
  };
}

/** Convert backend snake_case contact to PreviewCardData */
function toPreviewCardData(contact: Record<string, any>): PreviewCardData {
  return {
    action: contact.action,
    fields: {
      firstName: contact.fields?.first_name || contact.fields?.firstName,
      lastName: contact.fields?.last_name || contact.fields?.lastName,
      title: contact.fields?.title,
      company: contact.fields?.company,
      email: contact.fields?.email,
      phone: contact.fields?.phone,
    },
    existingEntityId: contact.existing_entity_id || contact.existingEntityId,
    suggestionId: contact.suggestion_id || contact.suggestionId,
  };
}

/** Build a batch-preview-card message from batch extraction data */
export function buildBatchPreviewMessage(
  data: Record<string, any>
): ChatMessageData {
  const contacts = (data.contacts || []).map(toPreviewCardData);
  const tags: TagProposalUI[] = (data.tags || []).map(
    (tag: Record<string, any>) => ({
      name: tag.name,
      action: tag.action,
      existingEntityId: tag.existing_entity_id || tag.existingEntityId,
    })
  );
  return {
    id: `batch-${Date.now()}`,
    type: 'batch-preview-card',
    content: '',
    timestamp: new Date(),
    batchPreviewData: {
      contacts,
      tags,
      eventTitle: data.event_title || data.eventTitle,
      eventDate:
        data.event_date ||
        data.eventDate ||
        new Date().toISOString().slice(0, 10),
    },
  };
}

/** Build a generic error assistant message */
export function buildErrorMessage(t: TFunction): ChatMessageData {
  return {
    id: `error-${Date.now()}`,
    type: 'assistant',
    content: t('chat.extractionError', {
      defaultValue: 'Something went wrong during extraction. Please try again.',
    }),
    timestamp: new Date(),
    failed: true,
  };
}

/** Build an enrichment preview card from backend response */
export function buildEnrichmentPreviewMessage(
  data: Record<string, any>
): ChatMessageData {
  return {
    id: `enrichment-${Date.now()}`,
    type: 'enrichment-preview-card',
    content: '',
    timestamp: new Date(),
    enrichmentPreviewData: {
      enrichmentId: data.enrichment_id || data.enrichmentId,
      targetEntityId: data.target_entity_id || data.targetEntityId,
      targetEntityName: data.target_entity_name || data.targetEntityName,
      updates: (data.updates || []).map((u: Record<string, any>) => ({
        field: u.field,
        currentValue: u.current_value || u.currentValue,
        proposedValue: u.proposed_value || u.proposedValue,
      })),
      relations: (data.relations || []).map((r: Record<string, any>) => ({
        relationType: r.relation_type || r.relationType,
        targetEntityType: r.target_entity_type || r.targetEntityType,
        targetEntityName: r.target_entity_name || r.targetEntityName,
        targetEntityId: r.target_entity_id || r.targetEntityId,
        action: r.action,
      })),
    },
  };
}

/** Build a batch confirm IPC request from camelCase params */
export function buildBatchConfirmRequest(params: {
  items: Array<{ suggestionId: string; action: 'confirm' | 'dismiss' }>;
  tags: Array<{
    name: string;
    action: 'apply-existing' | 'create-new' | 'dismiss';
    existingEntityId?: string;
  }>;
  createEventNote: boolean;
  eventTitle?: string;
  sessionId?: string;
}) {
  return {
    items: params.items.map((item) => ({
      suggestion_id: item.suggestionId,
      action: item.action,
    })),
    tags: params.tags.map((tag) => ({
      name: tag.name,
      action: tag.action,
      existing_entity_id: tag.existingEntityId,
    })),
    create_event_note: params.createEventNote,
    event_title: params.eventTitle,
    session_id: params.sessionId,
  };
}

/** Build a query-result message from NL query response */
export function buildQueryResultMessage(
  data: Record<string, any>
): ChatMessageData {
  const results: QueryResultItemUI[] = (data.results || []).map(
    (item: Record<string, any>) => ({
      entityId: item.entity_id || item.entityId,
      name: item.name,
      entityType: item.entity_type || item.entityType,
      properties: item.properties || {},
      score: item.score,
    })
  );
  return {
    id: `query-${Date.now()}`,
    type: 'query-result',
    content: '',
    timestamp: new Date(),
    queryResultData: {
      results,
      total: data.total ?? results.length,
    },
  };
}

/** Build batch result message content */
export function buildBatchResultContent(
  success: boolean,
  params: { items: Array<{ action: string }> },
  t: TFunction
): string {
  if (!success) {
    return t('chat.batch.error', {
      defaultValue: 'Failed to confirm batch. Please try again.',
    });
  }
  const confirmed = params.items.filter((i) => i.action === 'confirm').length;
  const dismissed = params.items.filter((i) => i.action === 'dismiss').length;
  return t('chat.batch.success', {
    defaultValue:
      'Batch confirmed: {{confirmed}} created, {{dismissed}} dismissed.',
    confirmed,
    dismissed,
  });
}
