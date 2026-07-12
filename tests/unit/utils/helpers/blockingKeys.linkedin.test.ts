// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  generateBlockingKeys,
  generateLinkedInUrlBlockingKeys,
} from '../../../../src/utils/helpers/blockingKeys';

// Story 50.2 AC3: a Contact's LinkedIn URL emits a `linkedin_url_norm:<canonical>`
// blocking key so the blocking stage can partition candidates by profile URL.
describe('generateLinkedInUrlBlockingKeys (Story 50.2)', () => {
  it('emits one canonical linkedin_url_norm key for a profile URL', () => {
    expect(
      generateLinkedInUrlBlockingKeys({
        linkedin_url: 'https://www.linkedin.com/in/Jane-Doe/?utm=x',
      })
    ).toEqual(['linkedin_url_norm:linkedin.com/in/jane-doe']);
  });

  it('emits nothing for a company/non-profile URL', () => {
    expect(
      generateLinkedInUrlBlockingKeys({
        linkedin_url: 'https://www.linkedin.com/company/acme',
      })
    ).toEqual([]);
  });

  it('emits nothing when no linkedin_url is present', () => {
    expect(generateLinkedInUrlBlockingKeys({})).toEqual([]);
  });
});

describe('generateBlockingKeys — Contact with linkedin_url', () => {
  it('includes the linkedin_url_norm key alongside email/phone keys', () => {
    const keys = generateBlockingKeys(
      {
        properties: {
          email: 'jane@example.com',
          linkedin_url: 'linkedin.com/in/jane-doe',
        },
      },
      'Contact'
    );
    expect(keys).toContain('linkedin_url_norm:linkedin.com/in/jane-doe');
    expect(keys).toContain('email_domain:example.com');
  });

  it('emits no URL blocking key for a Contact without a valid profile URL', () => {
    const keys = generateBlockingKeys(
      {
        properties: {
          email: 'jane@example.com',
          linkedin_url: 'https://www.linkedin.com/feed/',
        },
      },
      'Contact'
    );
    expect(keys.some((k) => k.startsWith('linkedin_url_norm:'))).toBe(false);
  });
});
