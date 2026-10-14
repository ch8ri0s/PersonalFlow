// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 86.8 (AR1) — evidence for `scripts/check-startup-bundle.cjs`.
 *
 * A Rollup/Vite plugin (used by the renderer build in electron.vite.config.js)
 * whose `generateBundle` writes `.vite/chunk-modules.json` next to Vite's
 * `.vite/manifest.json`: for every JS chunk, its file name, whether it is an
 * entry, its static `imports`, its `dynamicImports` and the module ids it
 * contains (repo-root relative, `/`-separated, the `\0` virtual-module marker
 * stripped). The manifest does not list a chunk's modules, so it cannot show
 * whether the entry's static closure reaches sigma, graphology or
 * RelationshipGraph.
 */
import { isAbsolute, relative, sep } from 'node:path';

/** Must match CHUNK_MAP_FILE in scripts/check-startup-bundle.cjs. */
export const CHUNK_MAP_FILE = '.vite/chunk-modules.json';

/**
 * @param {string} id a Rollup module id (absolute path, maybe `\0`-prefixed
 *   or `?query`-suffixed, or a bare virtual id)
 * @param {string} root the repo root
 */
export function toRepoRelative(id, root) {
  const bare = id.replaceAll('\0', '');
  const repoRelative = isAbsolute(bare) ? relative(root, bare) : bare;
  return repoRelative.split(sep).join('/');
}

/**
 * @param {{ root: string }} options `root`: the repo root module ids are made
 *   relative to
 * @returns {import('vite').Plugin}
 */
export function chunkModuleMapPlugin({ root }) {
  return {
    name: 'emit-chunk-module-map',
    apply: 'build',
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle)
        .filter((output) => output.type === 'chunk')
        .map((chunk) => ({
          fileName: chunk.fileName,
          isEntry: chunk.isEntry,
          imports: chunk.imports,
          dynamicImports: chunk.dynamicImports,
          moduleIds: chunk.moduleIds.map((id) => toRepoRelative(id, root)),
        }));
      this.emitFile({
        type: 'asset',
        fileName: CHUNK_MAP_FILE,
        source: `${JSON.stringify({ chunks }, null, 2)}\n`,
      });
    },
  };
}
