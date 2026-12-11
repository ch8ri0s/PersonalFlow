// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.10 (FR-L22, NFR-CF6): no bulk export to assistants.
 *
 * - No catalog tool's name, title or description offers an export, a dump,
 *   a backup or "all contacts".
 * - Every list-shaped read tool (one that takes a result-count argument)
 *   declares its bound: a JSON Schema `maximum`, or a "max N" in that
 *   argument's description (the handlers clamp to it). `find-contacts` is the
 *   one exemption, logged as DW-1190.
 * - A read tool without a count argument is scoped to the entities it names
 *   (a required id-shaped argument), or is listed below with why its answer stays bounded, so a new unbounded
 *   list tool fails here.
 * - One ledger frame is at most 1 MiB, the ceiling of any single answer.
 */
import { describe, it, expect } from 'vitest';
import * as z from 'zod/v4';
import { AGENT_CATALOG } from '../../../src/mcp/catalog';
import { LEDGER_MAX_FRAME_BYTES } from '../../../src/shared/agentLedger/wire';

/** Arguments that set how many results a call returns. */
const COUNT_ARGS = new Set(['limit', 'page_size']);

/**
 * List-shaped tools allowed to declare no bound, each naming its DW entry.
 * `find-contacts`: `limit` has no maximum, so a blank query returns every
 * in-scope contact up to the 1 MiB frame (D3; its files belong to #1196).
 */
const UNBOUNDED_EXEMPTIONS: Readonly<Record<string, string>> = {
  'find-contacts': 'DW-1190',
};

/** Read tools with no count argument that are not entity-scoped, and why. */
const BOUNDED_WITHOUT_COUNT: Readonly<Record<string, string>> = {
  'crm-summary': 'aggregate counts and top-N lists, no contact rows',
  'find-duplicates': 'the handler returns at most 50 pairs (MAX_PAIRS)',
};

/** An argument naming the entity a call is scoped to (`id`, `contact_id`, `entity_id_a`). */
const ENTITY_ID_ARG = /^(?:id|\w+_id(?:_[a-z])?|\w+_ids)$/;

const BULK_WORDING =
  /\b(export|exports|exporting|dump|backup|back up)\b|\ball (?:the |your |of the )?contacts\b|\bevery contact\b/i;

interface JsonProperty {
  maximum?: number;
  description?: string;
}

function propertiesOf(
  input: z.ZodObject<z.ZodRawShape>
): Record<string, JsonProperty> {
  const schema = z.toJSONSchema(input) as {
    properties?: Record<string, JsonProperty>;
  };
  return schema.properties ?? {};
}

/** True when `property` declares an upper bound. */
function declaresBound(property: JsonProperty): boolean {
  if (
    typeof property.maximum === 'number' &&
    property.maximum < Number.MAX_SAFE_INTEGER
  ) {
    return true;
  }
  return /\bmax\s+\d+/i.test(property.description ?? '');
}

const READ_TOOLS = AGENT_CATALOG.filter((entry) => entry.class === 'read');

describe('no bulk export to assistants (Story 92.10)', () => {
  it.each(AGENT_CATALOG.map((entry) => [entry.name, entry] as const))(
    '%s offers no export, dump, backup or "all contacts"',
    (_name, entry) => {
      const text = `${entry.name} ${entry.title} ${entry.description}`;
      expect(text).not.toMatch(BULK_WORDING);
    }
  );

  it('the wording check catches the phrases it guards', () => {
    for (const phrase of [
      'Export contacts',
      'dump the graph',
      'Back up your CRM',
      'Return all contacts',
      'list every contact',
    ]) {
      expect(phrase).toMatch(BULK_WORDING);
    }
  });

  it('every list-shaped read tool declares a bound, except the DW-logged exemptions', () => {
    const listShaped = READ_TOOLS.filter((entry) =>
      Object.keys(entry.input.shape).some((arg) => COUNT_ARGS.has(arg))
    );
    expect(listShaped.map((entry) => entry.name)).toContain('find-contacts');

    const unbounded = listShaped
      .filter((entry) => {
        const properties = propertiesOf(entry.input);
        return Object.entries(properties).some(
          ([arg, property]) => COUNT_ARGS.has(arg) && !declaresBound(property)
        );
      })
      .map((entry) => entry.name);

    expect([...unbounded].sort()).toEqual(
      Object.keys(UNBOUNDED_EXEMPTIONS).sort()
    );
    for (const reference of Object.values(UNBOUNDED_EXEMPTIONS)) {
      expect(reference).toMatch(/^DW-\d+$/);
    }
  });

  it('a read tool without a count argument is entity-scoped or listed with its bound', () => {
    const unexplained = READ_TOOLS.filter((entry) => {
      const shape = entry.input.shape;
      if (Object.keys(shape).some((arg) => COUNT_ARGS.has(arg))) return false;
      // eslint-disable-next-line security/detect-object-injection -- catalog names
      if (BOUNDED_WITHOUT_COUNT[entry.name]) return false;
      const scopedBy = Object.keys(shape).filter(
        (arg) =>
          ENTITY_ID_ARG.test(arg) &&
          // eslint-disable-next-line security/detect-object-injection -- schema keys
          !(shape[arg] as z.ZodType).isOptional()
      );
      return scopedBy.length === 0;
    }).map((entry) => entry.name);

    expect(unexplained).toEqual([]);
  });

  it('one ledger frame, and so one answer, is at most 1 MiB', () => {
    expect(LEDGER_MAX_FRAME_BYTES).toBe(1024 * 1024);
  });
});
