// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Test harness that boots a real LinkedIn HTTP server wired to an in-memory
 * Knowledge Graph.
 *
 * Mirrors the production wiring in src/plugins/linkedin/index.ts:46-72 so the
 * extension exercises the same routes against the same route handlers, only
 * with a disposable SQLite and an ephemeral port.
 */
import { createServer, type Server } from 'node:http';
import { AddressInfo } from 'node:net';

import {
  getLinkedinApiToken,
  resetLinkedinApiToken,
  routeLinkedinApi,
} from '../../../src/plugins/linkedin/server/linkedinApiServer';
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from '../../integration/kg/helpers/kg-test-setup';

export interface LinkedinServerHarness {
  port: number;
  token: string;
  env: KGTestEnvironment;
  stop: () => Promise<void>;
  start: () => Promise<void>;
  restart: () => Promise<void>;
  teardown: () => Promise<void>;
}

/**
 * Start a LinkedIn test server on an ephemeral port, backed by a fresh
 * in-memory KG environment.
 */
export async function startLinkedinTestServer(): Promise<LinkedinServerHarness> {
  const env = await setupKGTestEnvironment();

  let server: Server | null = null;
  let boundPort: number | null = null;

  const handlers = {
    createContact: (options: any) =>
      env.contactWorkflowService.createContact(options),
    searchByLinkedinUrl: async (linkedinUrl: string) => {
      const result = await env.searchService.findByProperty(
        'Contact',
        'linkedin_url',
        linkedinUrl
      );
      if (result.success && result.data && result.data.length > 0) {
        return result.data[0];
      }
      return null;
    },
    searchByName: async (firstName: string, lastName: string) => {
      const name = [firstName, lastName].filter(Boolean).join(' ').trim();
      const result = await env.searchService.searchByName(name, 'Contact');
      return result.data || [];
    },
    updateContact: (contactId: string, options: any) =>
      env.contactWorkflowService.updateContact(contactId, options),
    // onContactImported intentionally omitted — no Electron renderer to notify.
  };

  async function startServer(): Promise<void> {
    await new Promise<void>((resolvePromise, rejectPromise) => {
      const s = createServer((req, res) => {
        try {
          const fullUrl = new URL(req.url || '/', 'http://127.0.0.1');
          if (fullUrl.pathname.startsWith('/api/linkedin/')) {
            routeLinkedinApi(req, res, fullUrl, handlers);
            return;
          }
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, error: 'Not found' }));
        } catch (error) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              success: false,
              error: (error as Error).message,
            })
          );
        }
      });

      s.once('error', rejectPromise);
      const preferredPort = boundPort ?? 0;
      s.listen(preferredPort, '127.0.0.1', () => {
        s.off('error', rejectPromise);
        const address = s.address() as AddressInfo;
        boundPort = address.port;
        server = s;
        resolvePromise();
      });
    });
  }

  async function stopServer(): Promise<void> {
    if (!server) return;
    const s = server;
    server = null;
    await new Promise<void>((resolvePromise, rejectPromise) => {
      s.close((err) => (err ? rejectPromise(err) : resolvePromise()));
    });
  }

  await startServer();

  const harness: LinkedinServerHarness = {
    get port(): number {
      if (boundPort == null) {
        throw new Error('Server is not bound to a port');
      }
      return boundPort;
    },
    get token(): string {
      return getLinkedinApiToken();
    },
    env,
    async start() {
      if (server) return;
      await startServer();
    },
    async stop() {
      await stopServer();
    },
    async restart() {
      await stopServer();
      await startServer();
    },
    async teardown() {
      await stopServer();
      resetLinkedinApiToken();
      await teardownKGTestEnvironment(env);
    },
  };

  return harness;
}
