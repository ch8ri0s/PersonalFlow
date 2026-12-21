// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 93.2 — the snake_case → camelCase bridge (AD-5) for the onboarding
 * graph read: the preload forwards the channel's rows untouched, so the
 * typed `relationDirectClient` is what hands the pane camelCase.
 */
import { describe, expect, it, vi } from 'vitest';
import { relationDirectClient } from '../../../../ipc/clients';

describe('relationDirectClient.getOnboardingGraph', () => {
  it('converts the snapshot to camelCase, keys only', async () => {
    window.kg.relation.getOnboardingGraph = vi.fn().mockResolvedValue({
      success: true,
      data: {
        contact_total: 2,
        organisation_total: 1,
        contacts: [{ id: 'c_1' }, { id: 'c_2' }],
        organisations: [{ id: 'o_1', name: 'Acme_Corp' }],
        links: [{ contact_id: 'c_1', organisation_id: 'o_1' }],
      },
    });

    const result = await relationDirectClient.getOnboardingGraph({});

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      contactTotal: 2,
      organisationTotal: 1,
      contacts: [{ id: 'c_1' }, { id: 'c_2' }],
      organisations: [{ id: 'o_1', name: 'Acme_Corp' }],
      links: [{ contactId: 'c_1', organisationId: 'o_1' }],
    });
  });
});
