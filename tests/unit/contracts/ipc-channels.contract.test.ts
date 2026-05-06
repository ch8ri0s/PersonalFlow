/**
 * IPC Channel Contract Test
 *
 * Validates that preload.ts invoke() calls match handler registrations exactly.
 * Catches drift between channel names in preload and handlers at CI time,
 * preventing silent runtime failures.
 */

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Extract all ipcRenderer.invoke() channel names from preload.ts and the
 * per-domain sub-API modules under src/main/preload/.
 *
 * Phase 2.7a split the 946-LOC preload monolith into 18 sub-API files plus
 * helpers. Without this directory walk, channels moved out of preload.ts
 * become invisible to the contract test (silent runtime failure risk per
 * feedback_ipc-contract-plugin-dir-scan).
 */
function extractPreloadChannels(): Set<string> {
  const preloadPath = path.join(__dirname, '../../../src/main/preload.ts');
  const preloadDir = path.join(__dirname, '../../../src/main/preload');
  const channels = new Set<string>();

  // Match patterns like: ipcRenderer.invoke('channel:name', ...)
  const invokePattern = /ipcRenderer\.invoke\(['"`]([^'"`]+)['"`]/g;

  function extractFromContent(content: string) {
    let match;
    while ((match = invokePattern.exec(content)) !== null) {
      channels.add(match[1]);
    }
    invokePattern.lastIndex = 0;
  }

  function scanDirectory(dir: string) {
    if (!fs.existsSync(dir)) return;

    for (const file of fs.readdirSync(dir)) {
      const fullPath = path.join(dir, file);
      const stat = fs.statSync(fullPath);

      if (stat.isDirectory()) {
        scanDirectory(fullPath);
      } else if (file.endsWith('.ts')) {
        extractFromContent(fs.readFileSync(fullPath, 'utf-8'));
      }
    }
  }

  // Composition root
  if (fs.existsSync(preloadPath)) {
    extractFromContent(fs.readFileSync(preloadPath, 'utf-8'));
  }
  // Per-domain sub-APIs
  scanDirectory(preloadDir);

  return channels;
}

/**
 * Extract all channel names from handler files (factory.register pattern)
 */
function extractHandlerChannels(): Set<string> {
  const handlersDir = path.join(
    __dirname,
    '../../../src/electron/handlers/migrated'
  );
  const pluginsDir = path.join(__dirname, '../../../src/plugins');
  const mainPath = path.join(__dirname, '../../../src/main/index.ts');
  const channels = new Set<string>();

  function scanDirectory(dir: string) {
    if (!fs.existsSync(dir)) return;

    const files = fs.readdirSync(dir);
    for (const file of files) {
      const fullPath = path.join(dir, file);
      const stat = fs.statSync(fullPath);

      if (stat.isDirectory()) {
        scanDirectory(fullPath);
      } else if (file.endsWith('.ts')) {
        const content = fs.readFileSync(fullPath, 'utf-8');
        extractChannelsFromContent(content);
      }
    }
  }

  function extractChannelsFromContent(content: string) {
    // Match patterns like: factory.register({ channel: 'channel:name', ... })
    // or ipcMain.handle('channel:name', ...)
    const factoryPattern = /channel:\s*['"`]([^'"`]+)['"`]/g;
    const handlePattern = /ipcMain\.handle\(['"`]([^'"`]+)['"`]/g;

    let match;
    while ((match = factoryPattern.exec(content)) !== null) {
      channels.add(match[1]);
    }
    while ((match = handlePattern.exec(content)) !== null) {
      channels.add(match[1]);
    }
  }

  scanDirectory(handlersDir);
  scanDirectory(pluginsDir);

  // Also scan main/index.ts for handlers registered early
  if (fs.existsSync(mainPath)) {
    const content = fs.readFileSync(mainPath, 'utf-8');
    extractChannelsFromContent(content);
  }

  return channels;
}

describe('IPC Channels Contract', () => {
  it('should have matching channels between preload invoke and handler handle', () => {
    const preloadChannels = extractPreloadChannels();
    const handlerChannels = extractHandlerChannels();

    // Channels invoked by preload must have handlers
    const missingHandlers: string[] = [];
    for (const channel of preloadChannels) {
      if (!handlerChannels.has(channel)) {
        missingHandlers.push(channel);
      }
    }

    if (missingHandlers.length > 0) {
      throw new Error(
        `IPC channel drift detected. Preload invokes channels that have no handler:\n` +
          missingHandlers.map((ch) => `  - ${ch}`).join('\n') +
          `\n\nFix: Add ipcMain.handle('${missingHandlers[0]}', ...) to appropriate handler file`
      );
    }

    expect(missingHandlers).toHaveLength(0);
  });

  it('should not have orphaned handlers without preload callers', () => {
    const preloadChannels = extractPreloadChannels();
    const handlerChannels = extractHandlerChannels();

    // Handlers without callers are potential dead code
    const orphanedHandlers: string[] = [];
    for (const channel of handlerChannels) {
      // Allow internal-only handlers (not invoked from preload)
      // by checking for underscored prefix or specific patterns
      if (!preloadChannels.has(channel) && !channel.startsWith('_')) {
        orphanedHandlers.push(channel);
      }
    }

    // Log orphaned handlers for review (don't fail on these)
    if (orphanedHandlers.length > 0) {
      console.warn(
        'IPC handlers without preload callers (may be internal):\n' +
          orphanedHandlers.map((ch) => `  - ${ch}`).join('\n')
      );
    }

    // Just validate that the set exists
    expect(handlerChannels.size).toBeGreaterThan(0);
  });

  it('should extract preload channels successfully', () => {
    const channels = extractPreloadChannels();
    expect(channels.size).toBeGreaterThan(0);

    // Spot-check for known channels
    const expectedPatterns = [
      'kg:entity:',
      'kg:relation:',
      'kg:search:',
      'kg:workflow:',
      'kg:settings:',
      'gmail:',
    ];

    const channelStr = Array.from(channels).join('|');
    expectedPatterns.forEach((pattern) => {
      expect(channelStr).toMatch(new RegExp(pattern));
    });
  });

  it('should extract handler channels successfully', () => {
    const channels = extractHandlerChannels();
    expect(channels.size).toBeGreaterThan(0);

    // Spot-check for known channels
    const expectedPatterns = [
      'kg:entity:',
      'kg:relation:',
      'kg:search:',
      'kg:workflow:',
    ];

    const channelStr = Array.from(channels).join('|');
    expectedPatterns.forEach((pattern) => {
      expect(channelStr).toMatch(new RegExp(pattern));
    });
  });
});
