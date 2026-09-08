// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { routeCreateConfirmation } from '../../../src/renderer/src/hooks/domain/useStreamlinedWorkflow.confirmation';

const options = {
  backgroundMode: false,
  skipDuplicateCheck: false,
  skipCompanyExtraction: false,
  createMissingCompanies: true,
};

describe('routeCreateConfirmation', () => {
  it('opens the company dialog when companies were extracted', () => {
    const route = routeCreateConfirmation(
      {
        companyExtraction: {
          extractedCompanies: [
            {
              name: 'Acme',
              confidence: 0.9,
              source: 'domain',
              isExisting: false,
            },
          ],
        },
      },
      options
    );
    expect(route.showCompanyDialog).toBe(true);
    expect(route.showMergeDialog).toBe(false);
    expect(route.showConfirmation).toBe(false);
  });

  it('picks the highest-confidence duplicate for merge', () => {
    const route = routeCreateConfirmation(
      {
        duplicates: [
          { confidence: 0.4 },
          { confidence: 0.92 },
          { confidence: 0.7 },
        ],
      },
      options
    );
    expect(route.showMergeDialog).toBe(true);
    expect(route.selectedDuplicate?.confidence).toBe(0.92);
  });

  it('starts the timer only in background confirmation', () => {
    const idle = routeCreateConfirmation({}, options);
    expect(idle.showConfirmation).toBe(true);
    expect(idle.startTimer).toBe(false);

    const background = routeCreateConfirmation(
      {},
      { ...options, backgroundMode: true }
    );
    expect(background.startTimer).toBe(true);
  });
});
