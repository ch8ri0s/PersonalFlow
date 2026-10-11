// SPDX-License-Identifier: EUPL-1.2
/**
 * macOS extension intent validation schemas — Epic 64.
 *
 * These validate the *only* payload shape that crosses from
 * `personalFlowBroker` into the Electron main process:
 * `{ intent_type, payload }` on channel `kg:extension-intent`.
 *
 * The broker is not a trusted peer in the security sense — anything with
 * access to the App Group container socket can send frames — so the payload is
 * validated here with the same rigour as a renderer payload, and the
 * per-intent required fields mirror
 * `specs/001-macos-extensions-phase1/contracts/rpc-schema.json`.
 */
import { z } from 'zod';
import { uuidSchema } from './commonSchemas';

export const extensionIntentTypeSchema = z.enum([
  'add_contact',
  'log_interaction',
  'search_network',
  'capture_from_share',
  'get_contacts',
  'ping',
]);

export const addContactPayloadSchema = z
  .object({
    source: z.enum(['url', 'vcard']),
    url: z.string().url().max(2048).optional(),
    vcard: z.string().max(64_000).optional(),
    metadata: z
      .object({
        title: z.string().max(500).optional(),
        description: z.string().max(2000).optional(),
        image_url: z.string().url().max(2048).optional(),
      })
      .optional(),
  })
  .refine(
    (value) =>
      value.source === 'url' ? Boolean(value.url) : Boolean(value.vcard),
    { message: 'url is required when source=url; vcard when source=vcard' }
  );

export const logInteractionPayloadSchema = z.object({
  contact_id: uuidSchema,
  // ISO 8601; the Swift side sends `Date.ISO8601Format()`.
  date: z.string().min(4).max(64),
  type: z.enum(['meeting', 'call', 'email', 'note']).optional(),
  notes: z.string().max(10_000).optional(),
  attendees: z.array(uuidSchema).max(50).optional(),
});

export const searchNetworkPayloadSchema = z.object({
  query: z.string().min(1).max(256),
  limit: z.number().int().min(1).max(50).optional(),
});

export const captureFromSharePayloadSchema = z
  .object({
    payload_type: z.enum(['url', 'vcard', 'text']),
    url: z.string().url().max(2048).optional(),
    vcard: z.string().max(64_000).optional(),
    text: z.string().max(64_000).optional(),
    source_app: z.string().max(256).optional(),
    selection_context: z.string().max(2000).optional(),
  })
  .refine(
    (value) =>
      Boolean(
        value.payload_type === 'url'
          ? value.url
          : value.payload_type === 'vcard'
            ? value.vcard
            : value.text
      ),
    { message: 'the field matching payload_type must be present' }
  );

export const getContactsPayloadSchema = z.object({
  limit: z.number().int().min(1).max(1000).optional(),
  offset: z.number().int().min(0).optional(),
});

/**
 * The channel-level schema. `payload` stays a permissive record here and is
 * narrowed per `intent_type` by {@link extensionIntentPayloadSchemas} inside
 * the handler — a discriminated union at this level would reject unknown
 * intent types with a shape error instead of the "unknown intent" error the
 * RPC contract specifies.
 */
export const extensionIntentSchema = z.object({
  intent_type: extensionIntentTypeSchema,
  payload: z.record(z.string(), z.unknown()).optional(),
  source_app: z.string().max(256).optional(),
});

/** Per-intent payload validators, keyed by `intent_type`. */
export const extensionIntentPayloadSchemas = {
  add_contact: addContactPayloadSchema,
  log_interaction: logInteractionPayloadSchema,
  search_network: searchNetworkPayloadSchema,
  capture_from_share: captureFromSharePayloadSchema,
  get_contacts: getContactsPayloadSchema,
  ping: z.object({}).passthrough(),
} as const;

export const extensionSchemas = {
  intent: extensionIntentSchema,
  intentType: extensionIntentTypeSchema,
  addContact: addContactPayloadSchema,
  logInteraction: logInteractionPayloadSchema,
  searchNetwork: searchNetworkPayloadSchema,
  captureFromShare: captureFromSharePayloadSchema,
  getContacts: getContactsPayloadSchema,
};
