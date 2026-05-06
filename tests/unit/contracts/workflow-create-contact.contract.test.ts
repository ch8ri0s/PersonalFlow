// SPDX-License-Identifier: EUPL-1.2
/**
 * Workflow createContact IPC Contract Tests
 *
 * Pins the contract between the renderer's `workflowContactClient.createContact`
 * call and the main-process `workflowCreateContactSchema` Zod parser.
 *
 * The bug this guards against (originally fixed in 6e7fcd38):
 *
 *   The renderer was sending `{ data: {...} }` while the schema expected
 *   `{ contact_data: {...} }`. Because the renderer typed the param as
 *   `Record<string, unknown>`, TypeScript did not catch the drift, and Zod's
 *   default `.strip()` mode silently dropped the unknown `data` key. The
 *   schema's `.default({})` then filled `contact_data` with `{}`, the
 *   workflow service rejected the empty payload, and the user only saw a
 *   generic toast.
 *
 * These tests assert that:
 *   1. The shape the renderer ACTUALLY sends today (after createIPCClient's
 *      camelCase->snake_case transform) parses successfully through the real
 *      `workflowCreateContactSchema`.
 *   2. After parsing, `parsed.contact_data` is NON-EMPTY and contains the
 *      fields the renderer populated.
 *
 * If any drift creeps back in (e.g. someone reverts the envelope key from
 * `contact_data` back to `data`), assertion (2) fails because Zod silently
 * drops the unknown key and `contact_data` defaults to `{}`.
 */
import { describe, it, expect } from 'vitest';
import type { WorkflowContactOperations } from '../../../src/renderer/src/ipc/operations/contactOperations';
import { workflowCreateContactSchema } from '../../../src/electron/validation/workflowSchemas';

/**
 * Type-level assertion: the renderer operation's `contact_data` field MUST
 * remain the outer key the schema expects. If anyone renames it on either
 * side, this assignment stops type-checking.
 */
type CreateContactParam = Parameters<
  WorkflowContactOperations['createContact']
>[0];

const _typeCheck = (p: CreateContactParam): { contact_data: unknown } => p;
void _typeCheck;

describe('Workflow createContact IPC contract', () => {
  it('accepts the exact envelope shape the renderer sends', () => {
    // Construct the payload to match WorkflowContactOperations['createContact']
    // — this is the literal shape `workflowContactClient.createContact(...)`
    // dispatches to `kg:workflow:createContact` after the snake_case transform
    // applied by createIPCClient (see src/renderer/src/ipc/clients.ts:104-108).
    const payload: CreateContactParam = {
      contact_data: {
        first_name: 'Alice',
        last_name: 'Anders',
        email: 'a@example.com',
        company: 'Acme Corp',
        job_title: 'CEO',
      },
    };

    const result = workflowCreateContactSchema.safeParse(payload);

    // (1) Parse must succeed.
    expect(result.success).toBe(true);
    if (!result.success) return;

    // (2) `contact_data` must be NON-EMPTY and round-trip the renderer fields.
    //     This is the assertion that catches the data-vs-contact_data drift:
    //     if the outer key were `data`, Zod would .strip() it and default
    //     contact_data to {}, making this assertion fail.
    expect(Object.keys(result.data.contact_data).length).toBeGreaterThan(0);
    expect(result.data.contact_data.first_name).toBe('Alice');
    expect(result.data.contact_data.last_name).toBe('Anders');
    expect(result.data.contact_data.email).toBe('a@example.com');
    expect(result.data.contact_data.company).toBe('Acme Corp');
    expect(result.data.contact_data.job_title).toBe('CEO');
  });

  it('produces an empty contact_data when the legacy `data` envelope is used (regression guard)', () => {
    // Negative control: this is the buggy shape that 6e7fcd38 fixed.
    // It demonstrates exactly WHY the assertions above matter: Zod's default
    // `.strip()` silently drops unknown keys, and `.default({})` masks the
    // omission so `safeParse` returns success.
    const buggyPayload = {
      data: {
        first_name: 'Alice',
        last_name: 'Anders',
        email: 'a@example.com',
      },
    };

    const result = workflowCreateContactSchema.safeParse(buggyPayload);

    // Parsing technically succeeds — that's the core of the trap.
    expect(result.success).toBe(true);
    if (!result.success) return;

    // But `contact_data` is EMPTY because the unknown `data` key was stripped
    // and the schema's `.default({})` kicked in. The positive test above
    // depends on this asymmetry to detect drift.
    expect(result.data.contact_data).toEqual({});
  });
});
