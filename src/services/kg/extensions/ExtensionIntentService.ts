// SPDX-License-Identifier: EUPL-1.2
/**
 * ExtensionIntentService — Epic 64 (macOS Extensions Phase 1).
 *
 * Executes the intents that sandboxed macOS extensions (App Intents, Share
 * Extension, Spotlight) send through `personalFlowBroker`. The broker is
 * stateless and never touches SQLite; this service is the point where an
 * extension intent becomes a Knowledge Graph write, inside the single process
 * allowed to make one.
 *
 * Contract: `specs/001-macos-extensions-phase1/contracts/rpc-schema.json`.
 * Params and results are snake_case — they cross a Swift↔Node boundary, not
 * the preload transform, so no camelCase ever appears on this path.
 *
 * Deliberately thin: every intent maps onto the existing entity / search /
 * observation services rather than introducing extension-specific write paths
 * (spec: "reuse existing contact/observation creation").
 */
import { randomUUID } from 'node:crypto';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { Entity } from '../../../types/kg/entity.types';
import { logger } from '../../../utils/logger';
import type {
  AddContactPayload,
  CaptureFromSharePayload,
  ContactSummary,
  ExtensionIntentRequest,
  ExtensionIntentServiceDeps,
  GetContactsPayload,
  LogInteractionPayload,
  SearchNetworkPayload,
} from './ExtensionIntentService.types';
import {
  parseUrlContact,
  parseVCard,
  type ParsedContactPayload,
} from './extensionPayloadParsers';

const SERVICE_UNAVAILABLE = 'SERVICE_UNAVAILABLE';
const INVALID_PAYLOAD = 'INVALID_PAYLOAD';
const NOT_FOUND = 'NOT_FOUND';

/** Where an extension-sourced record came from, for provenance. */
export const EXTENSION_SOURCE = 'macos_extension';

export class ExtensionIntentService {
  private readonly deps: ExtensionIntentServiceDeps;
  private readonly version: string;

  constructor(deps: ExtensionIntentServiceDeps, version = '1.0.0') {
    this.deps = deps;
    this.version = version;
  }

  /**
   * Single entry point — mirrors the broker's single `kg:extension-intent`
   * channel. Returns a `ServiceResult`; the caller (IPC handler or socket
   * server) is responsible for shaping it into a JSON-RPC response.
   */
  async execute(
    request: ExtensionIntentRequest
  ): Promise<ServiceResult<Record<string, unknown>>> {
    const payload = request.payload ?? {};
    logger.debug('Executing extension intent', {
      intent_type: request.intent_type,
      source_app: request.source_app,
    });

    switch (request.intent_type) {
      case 'ping':
        return {
          success: true,
          data: { status: 'pong', broker_version: this.version },
        };
      case 'add_contact':
        return this.addContact(payload as unknown as AddContactPayload);
      case 'log_interaction':
        return this.logInteraction(
          payload as unknown as LogInteractionPayload,
          request.source_app
        );
      case 'search_network':
        return this.searchNetwork(payload as unknown as SearchNetworkPayload);
      case 'capture_from_share':
        return this.captureFromShare(
          payload as unknown as CaptureFromSharePayload
        );
      case 'get_contacts':
        return this.getContacts(payload as unknown as GetContactsPayload);
      default:
        return {
          success: false,
          error: `Unknown intent type: ${String(request.intent_type)}`,
          code: 'UNKNOWN_INTENT',
        };
    }
  }

  // -------------------------------------------------------------------------
  // add_contact
  // -------------------------------------------------------------------------

  private async addContact(
    payload: AddContactPayload
  ): Promise<ServiceResult<Record<string, unknown>>> {
    const { entityService } = this.deps;
    if (!entityService) {
      return {
        success: false,
        error: 'Entity service not available',
        code: SERVICE_UNAVAILABLE,
      };
    }

    const parsed =
      payload.source === 'vcard'
        ? parseVCard(payload.vcard ?? '')
        : parseUrlContact(payload.url ?? '', payload.metadata);

    if (!parsed) {
      return {
        success: false,
        error:
          payload.source === 'vcard'
            ? 'Invalid vcard: no name found'
            : 'Invalid params: missing or unusable url',
        code: INVALID_PAYLOAD,
      };
    }

    // Cheap same-URL guard so repeated Share Sheet taps on one profile do not
    // mint duplicates. Full deduplication stays with the dedup pipeline.
    const existing = await this.findExistingContact(parsed);
    if (existing) {
      return {
        success: true,
        data: {
          contact_id: existing.id,
          name: existing.name ?? parsed.name,
          is_new: false,
        },
      };
    }

    const result = await entityService.createEntity('Contact', {
      name: parsed.name,
      properties: parsed.properties,
      source: EXTENSION_SOURCE,
    });

    if (!result.success || !result.data) {
      return {
        success: false,
        error: result.error ?? 'Failed to create contact',
        code: result.code ?? 'CREATE_FAILED',
      };
    }

    return {
      success: true,
      data: {
        contact_id: result.data.id,
        name: result.data.name ?? parsed.name,
        is_new: true,
      },
    };
  }

  private async findExistingContact(
    parsed: ParsedContactPayload
  ): Promise<Entity | null> {
    const { searchService } = this.deps;
    const url = parsed.properties.linkedin_url ?? parsed.properties.profile_url;
    if (!searchService || typeof url !== 'string') return null;

    const result = await searchService.search({
      query: parsed.name,
      entity_types: ['Contact'],
      limit: 10,
    });
    if (!result.success || !result.data) return null;

    for (const hit of result.data) {
      const properties = hit.entity.properties ?? {};
      if (
        properties.linkedin_url === url ||
        properties.profile_url === url ||
        properties.source_url === url
      ) {
        return hit.entity;
      }
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // log_interaction
  // -------------------------------------------------------------------------

  private async logInteraction(
    payload: LogInteractionPayload,
    sourceApp?: string
  ): Promise<ServiceResult<Record<string, unknown>>> {
    const { entityService, observationRepository } = this.deps;
    if (!entityService || !observationRepository) {
      return {
        success: false,
        error: 'Entity service or observation repository not available',
        code: SERVICE_UNAVAILABLE,
      };
    }
    if (!payload.contact_id || !payload.date) {
      return {
        success: false,
        error: 'Invalid params: contact_id and date are required',
        code: INVALID_PAYLOAD,
      };
    }

    const contact = await entityService.getEntity(payload.contact_id);
    if (!contact.success || !contact.data) {
      return {
        success: false,
        error: 'Contact not found',
        code: NOT_FOUND,
        metadata: { contact_id: payload.contact_id },
      };
    }

    const observationId = randomUUID();
    const interactionType = payload.type ?? 'note';

    observationRepository.create({
      id: observationId,
      entity_id: payload.contact_id,
      observation_type: 'interaction',
      category: interactionType,
      content: payload.notes ?? `${interactionType} logged from macOS`,
      properties: {
        interaction_date: payload.date,
        interaction_type: interactionType,
        attendees: payload.attendees ?? [],
        source_app: sourceApp ?? null,
      },
      confidence: 1,
      source: EXTENSION_SOURCE,
    });

    return {
      success: true,
      data: {
        observation_id: observationId,
        contact_id: payload.contact_id,
        date: payload.date,
      },
    };
  }

  // -------------------------------------------------------------------------
  // search_network
  // -------------------------------------------------------------------------

  private async searchNetwork(
    payload: SearchNetworkPayload
  ): Promise<ServiceResult<Record<string, unknown>>> {
    const { searchService } = this.deps;
    if (!searchService) {
      return {
        success: false,
        error: 'Search service not available',
        code: SERVICE_UNAVAILABLE,
      };
    }

    const query = (payload.query ?? '').trim();
    if (!query) {
      return {
        success: false,
        error: 'Invalid params: query is required',
        code: INVALID_PAYLOAD,
      };
    }
    if (query.length > 256) {
      return {
        success: false,
        error: 'Query too long',
        code: INVALID_PAYLOAD,
        metadata: { max_length: 256 },
      };
    }

    const limit = clampInteger(payload.limit ?? 10, 1, 50);
    const result = await searchService.search({
      query,
      entity_types: ['Contact'],
      limit,
    });
    if (!result.success || !result.data) {
      return {
        success: false,
        error: result.error ?? 'Search failed',
        code: result.code ?? 'SEARCH_FAILED',
      };
    }

    const contacts = result.data.map((hit) => toContactSummary(hit.entity));
    return { success: true, data: { contacts, total: contacts.length } };
  }

  // -------------------------------------------------------------------------
  // capture_from_share
  // -------------------------------------------------------------------------

  private async captureFromShare(
    payload: CaptureFromSharePayload
  ): Promise<ServiceResult<Record<string, unknown>>> {
    switch (payload.payload_type) {
      case 'url':
      case 'vcard': {
        const result = await this.addContact({
          source: payload.payload_type,
          url: payload.url,
          vcard: payload.vcard,
        });
        if (!result.success) return result;
        const name = String(result.data?.name ?? 'Contact');
        return {
          success: true,
          data: {
            status: 'added',
            contact_id: result.data?.contact_id,
            message:
              result.data?.is_new === false
                ? `${name} is already in PersonalFLOW`
                : `Added ${name} to PersonalFLOW`,
          },
        };
      }
      case 'text':
        return this.captureText(payload);
      default:
        return {
          success: false,
          error: 'Failed to extract payload',
          code: INVALID_PAYLOAD,
          metadata: { reason: 'unsupported payload_type' },
        };
    }
  }

  private async captureText(
    payload: CaptureFromSharePayload
  ): Promise<ServiceResult<Record<string, unknown>>> {
    const { entityService } = this.deps;
    if (!entityService) {
      return {
        success: false,
        error: 'Entity service not available',
        code: SERVICE_UNAVAILABLE,
      };
    }
    const text = (payload.text ?? '').trim();
    if (!text) {
      return {
        success: false,
        error: 'Failed to extract payload',
        code: INVALID_PAYLOAD,
        metadata: { reason: 'empty text selection' },
      };
    }

    // Shared text has no contact to attach to yet, so it lands as a Note the
    // user can triage in-app — never as a silent contact guess.
    const result = await entityService.createEntity('Note', {
      name: text.slice(0, 80),
      properties: {
        content: text,
        source_app: payload.source_app ?? null,
        selection_context: payload.selection_context ?? null,
        captured_at: new Date().toISOString(),
      },
      source: EXTENSION_SOURCE,
    });

    if (!result.success || !result.data) {
      return {
        success: false,
        error: result.error ?? 'Failed to capture text',
        code: result.code ?? 'CREATE_FAILED',
      };
    }

    return {
      success: true,
      data: {
        status: 'added',
        note_id: result.data.id,
        message: 'Saved to PersonalFLOW',
      },
    };
  }

  // -------------------------------------------------------------------------
  // get_contacts
  // -------------------------------------------------------------------------

  private async getContacts(
    payload: GetContactsPayload
  ): Promise<ServiceResult<Record<string, unknown>>> {
    const { entityService } = this.deps;
    if (!entityService) {
      return {
        success: false,
        error: 'Entity service not available',
        code: SERVICE_UNAVAILABLE,
      };
    }

    const limit = clampInteger(payload.limit ?? 100, 1, 1000);
    const offset = Math.max(0, Math.trunc(payload.offset ?? 0));

    const result = await entityService.queryEntities(
      { type: 'Contact', is_current: true },
      { limit, offset, order_by: 'name' }
    );
    if (!result.success || !result.data) {
      return {
        success: false,
        error: result.error ?? 'Failed to list contacts',
        code: result.code ?? 'QUERY_FAILED',
      };
    }

    return {
      success: true,
      data: {
        contacts: result.data.entities.map(toContactSummary),
        total: result.data.total,
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function clampInteger(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export function toContactSummary(entity: Entity): ContactSummary {
  const properties = entity.properties ?? {};
  const name =
    entity.name ??
    [properties.first_name, properties.last_name].filter(Boolean).join(' ') ??
    '';
  return {
    contact_id: entity.id,
    name: name || 'Unknown',
    company:
      typeof properties.company === 'string' ? properties.company : undefined,
    headline:
      typeof properties.headline === 'string' ? properties.headline : undefined,
  };
}
