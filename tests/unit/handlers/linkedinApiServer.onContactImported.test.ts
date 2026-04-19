// @vitest-environment node
/**
 * Verifies that onContactImported is invoked only on successful imports/updates
 * and NOT on validation failures. This callback is the renderer-notification
 * hook (ctx.electron.sendToRenderer('linkedin:contact-imported', data) in
 * src/plugins/linkedin/index.ts:68-70) and is production-only — our
 * contract e2e harness omits it.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import http, { type Server } from 'node:http';
import { AddressInfo } from 'node:net';

import {
  getLinkedinApiToken,
  resetLinkedinApiToken,
  routeLinkedinApi,
} from '../../../src/plugins/linkedin/server/linkedinApiServer';

// ──────────────────────────────────────────────────────────────────────────────
// Test server harness
// ──────────────────────────────────────────────────────────────────────────────

async function postJson(
  port: number,
  path: string,
  body: unknown,
  token: string,
  method: 'POST' | 'PUT' = 'POST'
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          'X-PF-Token': token,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk: Buffer) => (data += chunk.toString()));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            body: data ? JSON.parse(data) : null,
          });
        });
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

describe('routeLinkedinApi — onContactImported callback', () => {
  let server: Server;
  let port: number;
  const onContactImported = vi.fn();
  const createContact = vi.fn();
  const updateContact = vi.fn();
  const searchByLinkedinUrl = vi.fn().mockResolvedValue(null);
  const searchByName = vi.fn().mockResolvedValue([]);

  beforeAll(async () => {
    resetLinkedinApiToken();
    server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (!url.pathname.startsWith('/api/linkedin/')) {
        res.writeHead(404).end();
        return;
      }
      routeLinkedinApi(req, res, url, {
        createContact,
        updateContact,
        searchByLinkedinUrl,
        searchByName,
        onContactImported,
      });
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
    resetLinkedinApiToken();
  });

  it('fires onContactImported on a successful POST /contact', async () => {
    onContactImported.mockClear();
    createContact.mockResolvedValueOnce({
      success: true,
      data: {
        contact: { id: 'abc', first_name: 'Ada', last_name: 'Lovelace' },
        was_merged: false,
        duplicates_found: [],
      },
    });

    const res = await postJson(
      port,
      '/api/linkedin/contact',
      {
        contact_data: {
          first_name: 'Ada',
          last_name: 'Lovelace',
        },
        duplicate_handling: 'check',
      },
      getLinkedinApiToken()
    );

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(onContactImported).toHaveBeenCalledTimes(1);
    // Callback receives the response body's `data` field.
    expect(onContactImported.mock.calls[0][0]).toMatchObject({
      contact: expect.objectContaining({ id: 'abc' }),
      is_new: true,
    });
  });

  it('does NOT fire onContactImported on a validation error', async () => {
    onContactImported.mockClear();
    createContact.mockClear();

    const res = await postJson(
      port,
      '/api/linkedin/contact',
      {
        contact_data: {
          first_name: 'Ada',
          last_name: 'Lovelace',
          // invalid: must be a URL
          linkedin_url: 'not-a-url',
        },
        duplicate_handling: 'check',
      },
      getLinkedinApiToken()
    );

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(onContactImported).not.toHaveBeenCalled();
    expect(createContact).not.toHaveBeenCalled();
  });

  it('does NOT fire onContactImported when createContact throws / returns 500', async () => {
    onContactImported.mockClear();
    createContact.mockResolvedValueOnce({
      success: false,
      error: 'db unavailable',
    });

    const res = await postJson(
      port,
      '/api/linkedin/contact',
      {
        contact_data: { first_name: 'Bob', last_name: 'Smith' },
        duplicate_handling: 'check',
      },
      getLinkedinApiToken()
    );

    expect(res.status).toBe(500);
    expect(onContactImported).not.toHaveBeenCalled();
  });

  it('fires onContactImported on a successful PUT /contact/:id update', async () => {
    onContactImported.mockClear();
    updateContact.mockResolvedValueOnce({
      success: true,
      data: {
        contact: { id: '11111111-1111-1111-1111-111111111111' },
        updated: true,
      },
    });

    const res = await postJson(
      port,
      '/api/linkedin/contact/11111111-1111-1111-1111-111111111111',
      { first_name: 'Ada', last_name: 'Lovelace', job_title: 'CEO' },
      getLinkedinApiToken(),
      'PUT'
    );

    expect(res.status).toBe(200);
    expect(onContactImported).toHaveBeenCalledTimes(1);
  });
});
