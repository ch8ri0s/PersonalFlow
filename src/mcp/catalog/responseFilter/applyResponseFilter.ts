// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4: the agent response filter. Runs after the tool on both agent
 * paths (the ledger's `AgentResponseFilter` seam and the headless
 * `registerCatalog` wrapper) with the calling host's grant settings, and is
 * the only place field redaction happens. In order:
 *
 * 1. Summaries Only projection, when the grant has it on;
 * 2. field redaction;
 * 3. provenance stripping;
 * 4. the typed envelope plus the "via PersonalFLOW" marker.
 *
 * It can only remove data or add envelope keys. A key the tool's projection
 * (`toolProjections.ts`) does not declare is dropped. Error results are
 * never redacted or projected: they only gain the marker. Pure; it never
 * throws into its caller: any failure returns the generic failure, never the
 * raw data.
 */
import { HANDLER_FAILED_MESSAGE } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { RedactionField } from '../../../shared/agentSurface/agentHostGrant';
import type { AgentToolName } from '../entries';
import type { AgentToolResult } from '../handlerTypes';
import { envelopePayload, withAgentMarker, type EntityRef } from './envelope';
import { PROVENANCE_KEYS, stripKeysDeep } from './provenance';
import {
  REDACTED_RECORD_KEYS,
  dropTextCarryingRedactedKind,
  isRedactedRecordKey,
} from './redaction';
import type { ResponseFilterSettings } from './settings';
import {
  ENTITY_RECORD_KEYS,
  type ArrayShape,
  type ObjectShape,
  type RecordShape,
  type RefShape,
  type Shape,
  type ValueShape,
} from './shapes';
import { summarizeRecord } from './summaries';
import { TOOL_PROJECTIONS } from './toolProjections';

type Json = Record<string, unknown>;

/** Marks a key to drop. */
const OMIT = Symbol('omit');

interface FilterContext {
  summaries: boolean;
  redacted: ReadonlySet<RedactionField>;
  /** Keys stripped inside every kept value. */
  denied: ReadonlySet<string>;
  refs: Map<string, string | null>;
}

function isPlainObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function addRef(ctx: FilterContext, id: unknown, type: string | null): void {
  if (typeof id !== 'string' || id === '') return;
  if (!ctx.refs.has(id) || (ctx.refs.get(id) === null && type !== null)) {
    ctx.refs.set(id, type);
  }
}

function projectKeys(
  input: Json,
  keys: Readonly<Record<string, Shape>>,
  ctx: FilterContext,
  isDropped: (key: string) => boolean = () => false
): Json {
  // The payload's own key order is kept; an undeclared key is dropped.
  const out: Json = {};
  for (const [key, child] of Object.entries(input)) {
    if (!Object.hasOwn(keys, key) || isDropped(key)) continue;
    // eslint-disable-next-line security/detect-object-injection -- own declared key checked above
    const projected = project(keys[key], child, ctx);
    // eslint-disable-next-line security/detect-object-injection -- declared key
    if (projected !== OMIT) out[key] = projected;
  }
  return out;
}

function projectRecord(
  shape: RecordShape,
  input: unknown,
  ctx: FilterContext
): unknown {
  if (input === null) return null;
  if (!isPlainObject(input)) return OMIT;
  const type =
    typeof input.type === 'string' ? input.type : (shape.defaultType ?? null);
  addRef(ctx, input.id, type);
  const dropped = (key: string) => isRedactedRecordKey(key, type, ctx.redacted);
  if (ctx.summaries) {
    const summary = summarizeRecord(input, type);
    if (dropped('name')) delete summary.name;
    else summary.name = maskRedactedKindInName(summary.name, ctx);
    return summary;
  }
  return projectKeys(
    input,
    { ...ENTITY_RECORD_KEYS, ...shape.extra },
    ctx,
    dropped
  );
}

function projectValue(
  shape: ValueShape,
  input: unknown,
  ctx: FilterContext
): unknown {
  if (shape.freeText && ctx.summaries) return OMIT;
  if (shape.redact && ctx.redacted.has(shape.redact)) return OMIT;
  if (shape.personName) return maskRedactedKindInName(input, ctx);
  const stripped = stripKeysDeep(input, ctx.denied);
  // D8: free text that carries a redacted kind is dropped whole.
  return shape.freeText
    ? dropTextCarryingRedactedKind(stripped, ctx.redacted)
    : stripped;
}

/**
 * A name-bearing string that carries an email address (a contact with no
 * name falls back to its address, e.g. `gapReview`'s `display_name`) or a
 * phone number (a Meeting or Call titled with one) is null while that kind
 * is redacted (D8).
 */
function maskRedactedKindInName(input: unknown, ctx: FilterContext): unknown {
  return typeof input === 'string'
    ? dropTextCarryingRedactedKind(input, ctx.redacted)
    : input;
}

function projectRef(
  shape: RefShape,
  input: unknown,
  ctx: FilterContext
): unknown {
  addRef(ctx, input, shape.type ?? null);
  return typeof input === 'string' || input === null ? input : OMIT;
}

function projectArray(
  shape: ArrayShape,
  input: unknown,
  ctx: FilterContext
): unknown {
  if (!Array.isArray(input)) return OMIT;
  return input
    .map((item) => project(shape.of, item, ctx))
    .filter((item) => item !== OMIT);
}

function project(shape: Shape, input: unknown, ctx: FilterContext): unknown {
  switch (shape.kind) {
    case 'value':
      return projectValue(shape, input, ctx);
    case 'ref':
      return projectRef(shape, input, ctx);
    case 'object':
      if (input === null) return null;
      return isPlainObject(input) ? projectKeys(input, shape.keys, ctx) : OMIT;
    case 'array':
      return projectArray(shape, input, ctx);
    case 'record':
      return projectRecord(shape, input, ctx);
  }
}

function genericFailure(): AgentToolResult {
  return withAgentMarker({
    content: [{ type: 'text', text: HANDLER_FAILED_MESSAGE }],
    isError: true,
  });
}

function parseSuccessPayload(result: AgentToolResult): Json {
  if (result.content.length !== 1) {
    throw new Error('A success result must carry one text item');
  }
  const [first] = result.content;
  if (first.type !== 'text' || typeof first.text !== 'string') {
    throw new Error('A success result must carry one text item');
  }
  const parsed: unknown = JSON.parse(first.text);
  if (!isPlainObject(parsed)) {
    throw new Error('A success payload must be a JSON object');
  }
  return parsed;
}

/** Filter one success payload with its tool's projection. */
export function filterPayload(
  projection: ObjectShape,
  payload: Json,
  settings: ResponseFilterSettings
): Json {
  const redacted = new Set(settings.redacted_fields);
  const ctx: FilterContext = {
    summaries: settings.summaries_only,
    redacted,
    // Inside every kept value (relation `properties`, any free-form bag):
    // the host-provenance keys and the keys of each redacted kind.
    denied: new Set([
      ...PROVENANCE_KEYS,
      // eslint-disable-next-line security/detect-object-injection -- closed vocabulary
      ...[...redacted].flatMap((kind) => REDACTED_RECORD_KEYS[kind]),
    ]),
    refs: new Map(),
  };
  const projected = projectKeys(payload, projection.keys, ctx);
  const entity_refs: EntityRef[] = [...ctx.refs].map(([id, type]) => ({
    id,
    type,
  }));
  return envelopePayload(projected, {
    entity_refs,
    omitted_fields: settings.redacted_fields,
    summaries_only: settings.summaries_only,
  });
}

/**
 * Filter `result` of tool `entry.name` under `settings`. Never throws: a
 * failure (unknown tool, a payload that is not one JSON object) returns the
 * generic failure.
 */
export function applyResponseFilter(
  entry: { name: string },
  result: AgentToolResult,
  settings: ResponseFilterSettings
): AgentToolResult {
  try {
    if (result.isError === true) return withAgentMarker(result);
    if (!Object.hasOwn(TOOL_PROJECTIONS, entry.name)) return genericFailure();
    const projection = TOOL_PROJECTIONS[entry.name as AgentToolName];
    const filtered = filterPayload(
      projection,
      parseSuccessPayload(result),
      settings
    );
    return withAgentMarker({
      content: [{ type: 'text', text: JSON.stringify(filtered, null, 2) }],
    });
  } catch {
    return genericFailure();
  }
}
