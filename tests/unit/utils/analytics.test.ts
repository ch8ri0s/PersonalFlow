// SPDX-License-Identifier: EUPL-1.2
/**
 * Contract tests for the renderer analytics wrapper.
 *
 * The renderer used to send `{ name }` for page views while the main-process
 * schema validates `{ page }`, so every page view was silently rejected at the
 * IPC boundary. These tests validate the payloads the renderer actually emits
 * against the REAL Zod schemas the handlers use, so drift on either side fails
 * here instead of disappearing into a swallowed rejection.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  analyticsPageSchema,
  analyticsTrackSchema,
} from '../../../src/electron/validation/integrationSchemas';

type AnalyticsPayload = Record<string, unknown>;

const pageMock = vi.fn(async (_params: AnalyticsPayload) => ({
  success: true,
}));
const trackMock = vi.fn(async (_params: AnalyticsPayload) => ({
  success: true,
}));
const flushMock = vi.fn(async () => ({ success: true }));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  analyticsClient: {
    page: (params: AnalyticsPayload) => pageMock(params),
    track: (params: AnalyticsPayload) => trackMock(params),
    flush: () => flushMock(),
  },
}));

vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import { analytics } from '../../../src/renderer/src/utils/analytics';

describe('renderer analytics -> IPC contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('page()', () => {
    it('emits a payload the main-process page schema accepts', async () => {
      await analytics.page('dashboard');

      expect(pageMock).toHaveBeenCalledTimes(1);
      const payload = pageMock.mock.calls[0][0];
      expect(() => analyticsPageSchema.parse(payload)).not.toThrow();
    });

    it('sends the route under the `page` key, not `name`', async () => {
      await analytics.page('contacts/123');

      const payload = pageMock.mock.calls[0][0];
      expect(payload.page).toBe('contacts/123');
      expect(payload).not.toHaveProperty('name');
    });

    it('does not send the document title or referrer', async () => {
      await analytics.page('contacts/123');

      const properties = pageMock.mock.calls[0][0].properties as
        | Record<string, unknown>
        | undefined;
      expect(properties).not.toHaveProperty('title');
      expect(properties).not.toHaveProperty('referrer');
      expect(properties).not.toHaveProperty('url');
    });

    it('passes caller properties through', async () => {
      await analytics.page('dashboard', { section: 'contacts' });

      const payload = pageMock.mock.calls[0][0];
      expect(payload.properties).toEqual({ section: 'contacts' });
      expect(() => analyticsPageSchema.parse(payload)).not.toThrow();
    });
  });

  describe('track()', () => {
    it('emits a payload the main-process track schema accepts', async () => {
      await analytics.track('feature_used', { feature: 'search' });

      const payload = trackMock.mock.calls[0][0];
      expect(() => analyticsTrackSchema.parse(payload)).not.toThrow();
    });

    it('reports search shape rather than the query text', async () => {
      await analytics.trackSearch('Jane Doe', 3);

      const payload = trackMock.mock.calls[0][0];
      const properties = payload.properties as Record<string, unknown>;
      expect(payload.event).toBe('search');
      expect(properties).not.toHaveProperty('query');
      expect(properties.searchLength).toBe(8);
      expect(properties.results).toBe(3);
    });
  });
});
