// ESM resolve hook: remaps `import ... from 'electron'` to our stub.
import { fileURLToPath } from 'node:url';

const STUB_URL = new URL('./electron-stub.mjs', import.meta.url).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'electron') {
    return { url: STUB_URL, shortCircuit: true, format: 'module' };
  }
  return nextResolve(specifier, context);
}

void fileURLToPath; // silence unused import when bundler tree-shakes
