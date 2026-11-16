// SPDX-License-Identifier: EUPL-1.2
/**
 * SQLite Vector Extension Loader
 * Handles loading of sqlite-vec extension for vector search
 */

import type BetterSqlite3 from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { logger } from '../../../utils/logger';

/** Process facts the candidate list depends on (injected for tests). */
export interface VectorExtensionLocation {
  platform: NodeJS.Platform;
  arch: string;
  cwd: string;
  /** `process.resourcesPath` — set by Electron, undefined under plain Node. */
  resources_path: string | undefined;
}

/**
 * Where the sqlite-vec loadable library can live, most specific first.
 *
 * Mirrors sqlite-vec's own `getLoadablePath()` naming (its platform packages
 * are `sqlite-vec-<darwin|linux|windows>-<arch>`, so win32 maps to
 * `windows`). That function is not called directly: inside a packaged app it
 * resolves into `app.asar`, and a shared library inside the archive cannot be
 * dlopen()ed — electron-builder writes the real file to `app.asar.unpacked`.
 *
 * 1. `<resourcesPath>/app.asar.unpacked/node_modules/...` — packaged app.
 * 2. `<cwd>/node_modules/...` — development (cwd is the repo root). A packaged
 *    app launched from Finder runs with cwd `/`, so this never matches there.
 */
export function getVectorExtensionCandidates(
  location: VectorExtensionLocation
): string[] {
  const { platform, arch, cwd, resources_path } = location;
  const package_os = platform === 'win32' ? 'windows' : platform;
  const package_name = `sqlite-vec-${package_os}-${arch}`;
  const suffix =
    platform === 'win32' ? 'dll' : platform === 'darwin' ? 'dylib' : 'so';
  const library = path.join('node_modules', package_name, `vec0.${suffix}`);

  const candidates: string[] = [];
  if (resources_path) {
    candidates.push(path.join(resources_path, 'app.asar.unpacked', library));
  }
  candidates.push(path.join(cwd, library));
  return candidates;
}

/**
 * Load sqlite-vec extension for vector search
 * Returns true if loaded successfully, false otherwise
 */
export function loadVectorExtension(db: BetterSqlite3.Database): boolean {
  try {
    const searchedPaths = getVectorExtensionCandidates({
      platform: process.platform,
      arch: process.arch,
      cwd: process.cwd(),
      resources_path: process.resourcesPath || undefined,
    });

    const extensionPath =
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths constructed from trusted process values
      searchedPaths.find((candidate) => fs.existsSync(candidate)) ?? null;

    if (!extensionPath) {
      logger.warn('sqlite-vec extension not found in any expected location', {
        searchedPaths,
      });
      return false;
    }

    db.loadExtension(extensionPath);
    logger.info('sqlite-vec extension loaded successfully', {
      path: extensionPath,
    });
    return true;
  } catch (vecError) {
    logger.warn(
      'Failed to load sqlite-vec extension, vector search will be disabled',
      {
        error: vecError instanceof Error ? vecError.message : String(vecError),
      }
    );
    return false;
  }
}
