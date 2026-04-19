import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import http from 'http';
import { detectMode } from '../../../src/cli/lib/mode-detect';

describe('detectMode', () => {
  let server: http.Server;

  afterEach(() => {
    if (server) server.close();
  });

  it('returns "connected" when app health endpoint responds', async () => {
    server = http.createServer((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    await new Promise<void>((resolve) => server.listen(18765, resolve));

    const result = await detectMode({ port: 18765, timeoutMs: 1000 });
    expect(result).toBe('connected');
  });

  it('returns "standalone" when no app is running', async () => {
    // Use a port that is very unlikely to be in use
    const result = await detectMode({ port: 19999, timeoutMs: 500 });
    expect(result).toBe('standalone');
  });

  it('returns "standalone" when --standalone flag is set', async () => {
    const result = await detectMode({
      port: 18765,
      timeoutMs: 1000,
      forceStandalone: true,
    });
    expect(result).toBe('standalone');
  });
});
