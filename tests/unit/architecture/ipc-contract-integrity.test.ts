// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC Contract Integrity Test
 *
 * Story A2.2/A2.3 — CI test validates that every handler channel is allowed
 * by preload and security config. Snapshot makes channel additions/removals
 * visible in PRs. Dead preload prefix detection included.
 */
import { describe, it, expect, vi } from 'vitest';

// Unmock fs — the global setup mocks it, but this test reads real source files
vi.unmock('fs');

import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import {
  PRELOAD_PREFIXES,
  PRELOAD_EXACT_CHANNELS,
  PRELOAD_EVENT_CHANNELS,
  isChannelAllowedByPreload,
  isChannelAllowedBySecurity,
} from '../../../src/electron/handlers/channelRegistry';
import { defaultIPCSecurityConfig } from '../../../src/electron/handlers/securityConfig';

// ---------------------------------------------------------------------------
// Static extraction helpers
// ---------------------------------------------------------------------------

function findTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      results.push(...findTsFiles(fullPath));
    } else if (entry.endsWith('.ts') && !entry.endsWith('.test.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

function extractHandlerChannels(handlerDir: string): string[] {
  return [...new Set(extractHandlerChannelsWithDuplicates(handlerDir))].sort(
    (a, b) => a.localeCompare(b)
  );
}

// P-75 helper: walks handler files but preserves multiplicities so the
// uniqueness test can see when two files register the same channel.
function extractHandlerChannelsWithDuplicates(handlerDir: string): string[] {
  const files = findTsFiles(handlerDir);
  const channels: string[] = [];
  const channelRegex = /channel:\s*'([^']+)'/g;
  for (const file of files) {
    const content = readFileSync(file, 'utf-8');
    let m: RegExpExecArray | null;
    while ((m = channelRegex.exec(content)) !== null) {
      channels.push(m[1]);
    }
  }
  return channels;
}

/**
 * Extracts all channel names referenced via ipcRenderer.invoke() or
 * ipcRenderer.on() in preload.ts.
 */
function extractPreloadChannelsFromSource(preloadPath: string): string[] {
  const content = readFileSync(preloadPath, 'utf-8');
  const channels: string[] = [];
  const invokeRegex = /ipcRenderer\.(?:invoke|on)\('([^']+)'/g;
  let match: RegExpExecArray | null;
  while ((match = invokeRegex.exec(content)) !== null) {
    channels.push(match[1]);
  }
  return [...new Set(channels)].sort((a, b) => a.localeCompare(b));
}

function extractPreloadPrefixesFromSource(preloadPath: string): string[] {
  const content = readFileSync(preloadPath, 'utf-8');
  const blockMatch = content.match(
    /ALLOWED_CHANNEL_PREFIXES\s*=\s*\[([\s\S]*?)\]\s*as\s*const/
  );
  if (!blockMatch) return [];
  const prefixes: string[] = [];
  const stringRegex = /'([^']+)'/g;
  let match: RegExpExecArray | null;
  while ((match = stringRegex.exec(blockMatch[1])) !== null) {
    prefixes.push(match[1]);
  }
  return prefixes.sort((a, b) => a.localeCompare(b));
}

/**
 * Extract channels registered directly via ipcMain.handle() in a file.
 * Matches: ipcMain.handle('channel-name', ...)
 */
function extractMainProcessChannels(filePath: string): string[] {
  const content = readFileSync(filePath, 'utf-8');
  const channels: string[] = [];
  const regex = /ipcMain\.handle\(\s*'([^']+)'/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    channels.push(match[1]);
  }
  return channels;
}

// ---------------------------------------------------------------------------
// Paths and extracted data
// ---------------------------------------------------------------------------

const ROOT = process.cwd();
const HANDLER_DIR = join(ROOT, 'src/electron/handlers/migrated');
const PLUGIN_HANDLER_DIR = join(ROOT, 'src/plugins');
const MAIN_INDEX_PATH = join(ROOT, 'src/main/index.ts');
const PRELOAD_PATH = join(ROOT, 'src/main/preload.ts');
const PRELOAD_CHANNELS_HELPER_PATH = join(
  ROOT,
  'src/main/preload/helpers/channels.ts'
);

// Merge factory-registered channels + plugin channels + main-process channels
const factoryChannels = extractHandlerChannels(HANDLER_DIR);
const pluginChannels = extractHandlerChannels(PLUGIN_HANDLER_DIR);
const mainProcessChannels = extractMainProcessChannels(MAIN_INDEX_PATH);
const registeredChannels = [
  ...new Set([...factoryChannels, ...pluginChannels, ...mainProcessChannels]),
].sort((a, b) => a.localeCompare(b));

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('IPC Contract Integrity', () => {
  it('extracts a non-empty set of handler channels', () => {
    expect(registeredChannels.length).toBeGreaterThan(200);
  });

  // P-75: assert no two handler registrations share a channel name.
  // Duplicate `channel: 'kg:foo:bar'` across handler files means the
  // second registration silently overwrites the first (bug pattern
  // reproduced in P-17, the removed `registerAiProviderHandlers` block).
  it('no handler channel is registered more than once', () => {
    const collected = [
      ...extractHandlerChannelsWithDuplicates(HANDLER_DIR),
      ...extractHandlerChannelsWithDuplicates(PLUGIN_HANDLER_DIR),
      ...mainProcessChannels,
    ];
    const seen = new Map<string, number>();
    for (const ch of collected) {
      seen.set(ch, (seen.get(ch) ?? 0) + 1);
    }
    const duplicates = [...seen.entries()]
      .filter(([, count]) => count > 1)
      .map(([ch, count]) => `${ch} (x${count})`);
    expect(
      duplicates,
      `Duplicate handler registrations detected:\n  ${duplicates.join('\n  ')}`
    ).toEqual([]);
  });

  describe('preload allowlist coverage', () => {
    it('every registered handler channel is allowed by preload', () => {
      const denied: string[] = [];
      for (const channel of registeredChannels) {
        if (!isChannelAllowedByPreload(channel)) {
          denied.push(channel);
        }
      }
      expect(
        denied,
        `These handler channels are NOT allowed by preload:\n  ${denied.join('\n  ')}`
      ).toEqual([]);
    });
  });

  describe('security whitelist coverage', () => {
    it('every registered handler channel matches security whitelist', () => {
      const denied: string[] = [];
      const { channelWhitelist } = defaultIPCSecurityConfig;
      for (const channel of registeredChannels) {
        if (!isChannelAllowedBySecurity(channel, channelWhitelist)) {
          denied.push(channel);
        }
      }
      expect(
        denied,
        `These handler channels are NOT in the security whitelist:\n  ${denied.join('\n  ')}`
      ).toEqual([]);
    });
  });

  describe('no dead preload prefixes', () => {
    it('every preload prefix has at least one handler, event, or preload invoke channel', () => {
      // Collect all channels: handler registrations + event channels + preload invoke/on calls
      const preloadSourceChannels =
        extractPreloadChannelsFromSource(PRELOAD_PATH);
      const allChannels = [
        ...registeredChannels,
        ...PRELOAD_EVENT_CHANNELS,
        ...PRELOAD_EXACT_CHANNELS,
        ...preloadSourceChannels,
      ];

      // Prefixes that are intentionally in the allowlist for future use or
      // because they're sub-prefixes of 'kg:' (e.g. 'relation:' allows
      // both 'relation:*' and 'kg:relation:*' through the same prefix check).
      // Prefixes kept in the allowlist for backward compatibility (their
      // handlers moved under kg:* namespace) or reserved for future features.
      // If a prefix appears here but is actively used, remove it from this set.
      const LEGACY_OR_RESERVED_PREFIXES = new Set([
        // Legacy prefixes — handlers migrated to kg:relation:*, kg:search:*, etc.
        'relation:',
        'search:',
        'settings:',
        'user:',
        'update:',
        // Reserved for planned or integration-specific features
        'contactsNative:',
        'organization:',
        'workflow:',
        'contact-workflow:',
        'merge-workflow:',
        'import-workflow:',
        'public-linkedin:',
        'mac-contacts:',
        'intelligence:',
        'sync:',
        'migration:',
        'relationship:',
        'data:',
        'note:',
        'reminder:',
        'enrichment:',
      ]);

      const deadPrefixes: string[] = [];
      for (const prefix of PRELOAD_PREFIXES) {
        if (LEGACY_OR_RESERVED_PREFIXES.has(prefix)) continue;
        const hasMatch = allChannels.some((ch) => ch.startsWith(prefix));
        if (!hasMatch) {
          deadPrefixes.push(prefix);
        }
      }
      expect(
        deadPrefixes,
        `These preload prefixes have no handler, event, or preload invoke channels:\n  ${deadPrefixes.join('\n  ')}`
      ).toEqual([]);
    });
  });

  describe('registry mirrors preload source', () => {
    it('channel registry prefixes match preload.ts ALLOWED_CHANNEL_PREFIXES', () => {
      const sourcePrefixes = extractPreloadPrefixesFromSource(
        PRELOAD_CHANNELS_HELPER_PATH
      );
      const registryPrefixes = [...PRELOAD_PREFIXES].sort((a, b) =>
        a.localeCompare(b)
      );

      expect(registryPrefixes).toEqual(sourcePrefixes);
    });
  });

  describe('channel snapshot', () => {
    it('registered channel list matches snapshot', () => {
      expect(registeredChannels).toMatchSnapshot();
    });
  });
});
