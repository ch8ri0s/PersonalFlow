// HIDDEN TEST — never shown to candidate models.
import { describe, it, expect } from 'vitest';
import { makeCreateContactHandler } from './createContactHandler';
import type { KgChangeEvent } from './handlerTypes';

function harness(serviceImpl: unknown) {
  const calls: unknown[] = [];
  const broadcasts: KgChangeEvent[] = [];
  const service =
    serviceImpl === null
      ? null
      : {
          createContact: async (input: unknown) => {
            calls.push(input);
            return serviceImpl as never;
          },
        };
  const handler = makeCreateContactHandler({
    service: service as never,
    broadcast: (e) => broadcasts.push(e),
  });
  return { handler, calls, broadcasts };
}

describe('createContact IPC handler', () => {
  it('returns an error result and does not broadcast when the service is unavailable', async () => {
    const { handler, broadcasts } = harness(null);
    const res = await handler({ contact_data: { first_name: 'Ann' } });
    expect(res.success).toBe(false);
    expect(typeof res.error).toBe('string');
    expect(broadcasts).toHaveLength(0);
  });

  it('defaults create_relations to true and broadcasts a lowercased kg:change on success', async () => {
    const { handler, calls, broadcasts } = harness({
      success: true,
      data: { contact: { id: 'k1' } },
    });
    const res = await handler({ contact_data: { first_name: 'Ann' } });
    expect(res.success).toBe(true);
    expect((calls[0] as { create_relations: boolean }).create_relations).toBe(
      true
    );
    expect(broadcasts).toEqual([
      { entityType: 'contact', operation: 'created', entityId: 'k1' },
    ]);
  });

  it('passes create_relations through when provided', async () => {
    const { handler, calls } = harness({
      success: true,
      data: { contact: { id: 'k2' } },
    });
    await handler({ contact_data: {}, create_relations: false });
    expect((calls[0] as { create_relations: boolean }).create_relations).toBe(
      false
    );
  });

  it('does not broadcast when the service reports failure', async () => {
    const { handler, broadcasts } = harness({ success: false, error: 'boom' });
    const res = await handler({ contact_data: {} });
    expect(res.success).toBe(false);
    expect(broadcasts).toHaveLength(0);
  });

  it('does not broadcast when the created contact has no id', async () => {
    const { handler, broadcasts } = harness({
      success: true,
      data: { contact: {} },
    });
    await handler({ contact_data: {} });
    expect(broadcasts).toHaveLength(0);
  });
});
