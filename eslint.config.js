import js from '@eslint/js';
import typescript from '@typescript-eslint/eslint-plugin';
import typescriptParser from '@typescript-eslint/parser';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import security from 'eslint-plugin-security';
import noSecrets from 'eslint-plugin-no-secrets';
import sonarjs from 'eslint-plugin-sonarjs';
import unicorn from 'eslint-plugin-unicorn';

// Story 86.8 (AR1): graph hooks never travel through the hooks barrels.
const GRAPH_HOOK_NAMES = ['useGraphSeed', 'useGraphNavigation'];
const GRAPH_HOOK_BARREL_MESSAGE =
  'Import useGraphSeed / useGraphNavigation from their own module (hooks/domain/useGraphSeed, hooks/domain/useGraphNavigation), never through the hooks/ or hooks/domain/ barrel — graph code stays out of the startup bundle (Story 86.8, AR1; npm run check:startup-bundle).';
// Optional trailing `/` or `/index` (with or without an extension) after a
// barrel directory.
const BARREL_INDEX_SUFFIX = String.raw`(?:/|/index(?:\.[cm]?[jt]sx?)?)?$`;
// The renderer hooks barrels (`hooks/index.ts`, `hooks/domain/index.ts`)
// reached from outside hooks/: relative (`../hooks`, `../../hooks/domain/index`,
// `./hooks/domain`) or aliased (`@renderer/hooks`, `@/renderer/src/hooks/domain`).
const HOOKS_BARREL_REGEX = String.raw`^(?:(?:\.\./)+hooks(?:/domain)?|\./hooks/domain|(?:@renderer|@/renderer/src)/hooks(?:/domain)?)${BARREL_INDEX_SUFFIX}`;

// The src/** no-restricted-imports patterns. Shared by every block that
// sets the rule for a src/ subset, because flat config replaces — not
// merges — the same rule key for the files a later block matches.
const SRC_RESTRICTED_IMPORT_PATTERNS = [
  {
    group: [
      '**/ContactService.original',
      '**/GmailAuthenticationService.original',
    ],
    message:
      'Legacy duplicate detected. Use the unified service module instead.',
  },
  {
    group: [
      '**/IEntityRepository',
      '**/repositories/interfaces/IEntityRepository',
    ],
    importNames: ['Entity'],
    message:
      'Import Entity from src/types/kg/entity.types (the canonical Knowledge Graph shape). IEntityRepository no longer exports an Entity symbol.',
  },
  {
    regex:
      '^(assert|async_hooks|buffer|child_process|cluster|console|constants|crypto|dgram|diagnostics_channel|dns|domain|events|fs|http|http2|https|inspector|module|net|os|path|perf_hooks|process|punycode|querystring|readline|repl|stream|string_decoder|sys|timers|tls|trace_events|tty|url|util|v8|vm|wasi|worker_threads|zlib)(/.+)?$',
    message:
      "Use the node: protocol for Node.js built-ins (e.g. 'node:path' instead of 'path'). It cannot be shadowed by a userland package and skips the node_modules resolution step. (Sonar typescript:S7772)",
  },
  {
    // Story 86.8 (AR1): the graph hooks never travel through the renderer
    // hooks barrels (`hooks/index.ts`, `hooks/domain/index.ts`), relative
    // (`../hooks`, `../../hooks/domain/index`, `./hooks/domain`) or aliased
    // (`@renderer/hooks`, `@/renderer/src/hooks/domain`). The barrels keep
    // re-exporting them; module paths (`hooks/domain/useGraphSeed`) and
    // every other barrel name (`type EntityNodeData`) stay allowed. A bare
    // `./hooks` is the barrel only from src/renderer/src/ itself (see the
    // block for those files); elsewhere it is a component's own hooks/ dir,
    // and with `importNames` set ESLint rejects any `export * from` a
    // matching path.
    regex: HOOKS_BARREL_REGEX,
    importNames: GRAPH_HOOK_NAMES,
    message: GRAPH_HOOK_BARREL_MESSAGE,
  },
];

// Story 86.8 (AR1): inside hooks/ the barrels are reached as `.`, `..`,
// `./domain` or `../domain` (and their `/index` forms).
const HOOKS_INTERNAL_BARREL_PATTERN = {
  regex: String.raw`^(?:\.\.?(?:/\.\.)*|\.\.?/(?:\.\./)*domain)${BARREL_INDEX_SUFFIX}`,
  importNames: GRAPH_HOOK_NAMES,
  message: GRAPH_HOOK_BARREL_MESSAGE,
};

// Import direction (Story 86.3, AD-103): relative (`../layout`,
// `../../layout/AppShell`) and aliased (`@renderer/layout`,
// `@/renderer/src/layout`) imports of the renderer's layout/ directory.
const LAYOUT_IMPORT_PATTERN = {
  regex: String.raw`^(?:(?:\.\./)+|@renderer/|@/renderer/src/)layout(?:/.*)?$`,
  message:
    'pages/, graph-mode/, components/ and stores/ must not import layout/ — the shell composes content, never the reverse (Story 86.3, AD-103). Move the shared piece out of layout/ or pass it in.',
};

// One way out of Graph mode (Story 86.9, AD-116): the surfaces reachable in
// Graph mode reach shell routes only through the store's navigateClassic.
const USE_NAVIGATE_BAN_MESSAGE =
  "Graph-reachable surfaces never call useNavigate — reach a shell route with the UI store's navigateClassic(path), the one way to a shell route in both modes, which also leaves Graph mode without a stale page (Story 86.9, AD-116).";
const ROUTER_PACKAGES = ['react-router-dom', 'react-router'];
const routerImportBans = (importNames, message) =>
  ROUTER_PACKAGES.map((name) => ({ name, importNames, message }));
// components/sidebar/ (Classic nav items are <Link>s): useNavigate only.
const USE_NAVIGATE_BANNED_PATHS = routerImportBans(
  ['useNavigate'],
  USE_NAVIGATE_BAN_MESSAGE
);
// The Graph-only surfaces: every router navigator, and the wrapper hooks
// that call one, would change the URL behind the still-rendered canvas.
const GRAPH_NAVIGATION_BAN_MESSAGE =
  "Graph-only surfaces never navigate through the router (useNavigate, Link, NavLink, Navigate, useLinkClickHandler) or the hooks that wrap it (useEntityNavigation, useContactNavigation) — the URL would change behind the canvas. Use the UI store's navigateClassic(path), the one way to a shell route (Story 86.9, AD-116).";
const GRAPH_NAVIGATION_BANNED_PATHS = routerImportBans(
  ['useNavigate', 'Link', 'NavLink', 'Navigate', 'useLinkClickHandler'],
  GRAPH_NAVIGATION_BAN_MESSAGE
);
const NAVIGATION_HOOK_NAMES = ['useEntityNavigation', 'useContactNavigation'];
// The wrapper hooks by module path (`../../hooks/domain/useEntityNavigation`,
// `./useContactNavigation`, aliased)...
const NAVIGATION_HOOK_MODULE_PATTERN = {
  regex: String.raw`(?:^|/)use(?:Entity|Contact)Navigation(?:\.[cm]?[jt]sx?)?$`,
  message: GRAPH_NAVIGATION_BAN_MESSAGE,
};
// ...and by name through the hooks barrels, from outside hooks/ (the same
// barrel forms as the Story 86.8 graph-hooks entry)...
const NAVIGATION_HOOK_BARREL_PATTERN = {
  regex: HOOKS_BARREL_REGEX,
  importNames: NAVIGATION_HOOK_NAMES,
  message: GRAPH_NAVIGATION_BAN_MESSAGE,
};
// ...and from inside hooks/domain/ (`.`, `..`, `./index`).
const NAVIGATION_HOOK_INTERNAL_BARREL_PATTERN = {
  ...HOOKS_INTERNAL_BARREL_PATTERN,
  importNames: NAVIGATION_HOOK_NAMES,
  message: GRAPH_NAVIGATION_BAN_MESSAGE,
};

// Story 91.11 (AD-29): one port talks to Ollama. Outside the port file that
// owns the client (src/services/ai/OllamaProvider.ts) and the constant module
// (src/services/ai/ollamaConfig.ts), no code may import a generation client
// (`ollama`, `ai-sdk-ollama`, `ai`, `@ai-sdk/*`) or the bundled
// `TextGenerationService`, build a `'text-generation'` /
// `'text2text-generation'` pipeline or hard-code the Ollama port `11434`.
// Static, dynamic, `require` and re-export forms are all covered; the port
// literal is matched on digit boundaries. Flat config replaces — not
// merges — `no-restricted-syntax` for the files a later block matches, so
// every block that sets the rule for a src/ subset spreads this list (today:
// the renderer window.kg gate). esquery regexes cannot hold a `/`, so `\x2F`
// stands for it. Pinned by
// tests/unit/architecture/ad29-single-generation-port.test.ts, which also
// scans the files ESLint does not lint.
const AD29_MODULE_REGEX = String.raw`/^(?:(?:ollama|ai-sdk-ollama|ai)(?:\x2F.*)?|@ai-sdk\x2F.*|(?:.*\x2F)?TextGenerationService(?:\.[cm]?[jt]sx?)?)$/`;
const AD29_IMPORT_MESSAGE =
  'AD-29: only the generation port talks to Ollama. Do not import ollama, ai-sdk-ollama, ai, @ai-sdk/* or the bundled TextGenerationService — generate through AIProviderManager (the GenerationPort). Only src/services/ai/OllamaProvider.ts owns the client.';
const AD29_RESTRICTED_SYNTAX = [
  ...[
    'ImportDeclaration',
    'ExportNamedDeclaration',
    'ExportAllDeclaration',
    'ImportExpression',
  ].map((node) => ({
    selector: `${node}[source.value=${AD29_MODULE_REGEX}]`,
    message: AD29_IMPORT_MESSAGE,
  })),
  {
    selector: `CallExpression[callee.name='require'][arguments.0.value=${AD29_MODULE_REGEX}]`,
    message: AD29_IMPORT_MESSAGE,
  },
  {
    selector: `TSExternalModuleReference[expression.value=${AD29_MODULE_REGEX}]`,
    message: AD29_IMPORT_MESSAGE,
  },
  {
    selector:
      'Literal[value=/^(?:text2text|text)-generation$/], TemplateElement[value.raw=/^(?:text2text|text)-generation$/]',
    message:
      "AD-29: no 'text-generation' / 'text2text-generation' pipeline — text generation runs on Ollama through AIProviderManager; the bundled pipeline is unreachable (Story 91.3).",
  },
  {
    selector:
      String.raw`Literal[value=11434], Literal[raw=/(?<!\d)11434(?!\d)/], TemplateElement[value.raw=/(?<!\d)11434(?!\d)/]`,
    message:
      'AD-29: do not hard-code the Ollama port 11434 — import OLLAMA_BASE_URL / OLLAMA_DEFAULT_PORT from src/services/ai/ollamaConfig.ts, the one constant module.',
  },
];

export default [
  // Global ignores — directories outside the main TypeScript project
  {
    ignores: [
      'apps/**',
      'tests/fixtures/entity-import-guard/**',
      // Stryker mutation-testing sandbox + reports (full repo copies —
      // ESLint flat config does not read .gitignore)
      '.stryker-tmp/**',
      'reports/**',
    ],
  },
  // Base configuration for all files
  {
    files: ['**/*.{ts,tsx,js,jsx}'],
    languageOptions: {
      parser: typescriptParser,
      parserOptions: {
        project: ['./tsconfig.eslint.json'],
        ecmaVersion: 2020,
        sourceType: 'module',
        ecmaFeatures: {
          jsx: true,
        },
      },
      globals: {
        console: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        module: 'readonly',
        require: 'readonly',
        global: 'readonly',
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        localStorage: 'readonly',
        alert: 'readonly',
        performance: 'readonly',
        fetch: 'readonly',
        NodeJS: 'readonly',
        jest: 'readonly',
        describe: 'readonly',
        it: 'readonly',
        expect: 'readonly',
        test: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
        setTimeout: 'readonly',
        setInterval: 'readonly',
        clearTimeout: 'readonly',
        clearInterval: 'readonly',
      },
    },
    plugins: {
      '@typescript-eslint': typescript,
      react,
      'react-hooks': reactHooks,
      security,
      'no-secrets': noSecrets,
      sonarjs,
    },
    settings: {
      react: {
        version: 'detect',
      },
    },
    rules: {
      // ESLint recommended rules
      ...js.configs.recommended.rules,

      // ESLint 10: three new rules added to eslint:recommended — turned off
      // because @typescript-eslint/no-unused-vars (with caughtErrorsIgnorePattern)
      // already covers the same intent; --max-warnings=0 would fail on existing
      // violations. Re-enable once a clean baseline is established.
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off',
      'no-unassigned-vars': 'off',

      // Configure base no-unused-vars to be off (TypeScript rule will handle it)
      'no-unused-vars': 'off',

      // TypeScript rules
      // Both type-safety rules are errors. Pre-existing violations are frozen
      // per file in eslint-suppressions.json and may only shrink.
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',

      // React rules
      'react/prop-types': 'off',
      'react/jsx-max-depth': ['error', { max: 6 }],
      'react/jsx-max-props-per-line': 'off', // Prettier controls prop formatting
      'react/function-component-definition': [
        'error',
        {
          namedComponents: 'arrow-function',
          unnamedComponents: 'arrow-function',
        },
      ],

      // React Hooks rules
      'react-hooks/exhaustive-deps': 'warn',
      'react-hooks/rules-of-hooks': 'error',

      // Maintainability rules
      'max-lines': [
        'error',
        { max: 500, skipComments: true, skipBlankLines: true },
      ],
      'max-lines-per-function': [
        'error',
        { max: 150, skipComments: true, skipBlankLines: true },
      ],
      complexity: ['error', { max: 15 }],
      'max-depth': ['error', { max: 5 }],
      'max-nested-callbacks': ['error', { max: 3 }],
      'max-params': ['error', { max: 5 }],

      // Import rules (simplified for flat config)
      // TODO: Re-enable import rules when eslint-plugin-import supports flat config
      
      // Security rules
      'security/detect-object-injection': 'warn',
      'security/detect-non-literal-fs-filename': 'warn',
      'security/detect-eval-with-expression': 'error',
      'security/detect-no-csrf-before-method-override': 'error',
      'security/detect-buffer-noassert': 'error',
      'security/detect-child-process': 'warn',
      'security/detect-disable-mustache-escape': 'error',
      'security/detect-new-buffer': 'error',
      'security/detect-possible-timing-attacks': 'warn',

      // No secrets rules
      'no-secrets/no-secrets': ['error', { tolerance: 5 }],

      // SonarJS code quality rules
      'sonarjs/no-duplicated-branches': 'error',
      'sonarjs/no-identical-functions': 'error',
      'sonarjs/no-redundant-jump': 'error',
      'sonarjs/no-unused-collection': 'error',
      'sonarjs/prefer-immediate-return': 'warn',
      'sonarjs/cognitive-complexity': ['error', 15],


      // Disallow console statements (use centralized logger instead)
      'no-console': 'error',

      // Disallow legacy duplicate imports
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/ContactService.original',
                '**/GmailAuthenticationService.original',
              ],
              message:
                'Legacy duplicate detected. Use the unified service module instead.',
            },
            {
              // Entity-type unification: the canonical Entity lives at
              // src/types/kg/entity.types.ts. IEntityRepository no longer
              // exports an Entity symbol. See
              // docs/05-implementation/2026-05-29-entity-types-unification/.
              group: [
                '**/IEntityRepository',
                '**/repositories/interfaces/IEntityRepository',
              ],
              importNames: ['Entity'],
              message:
                'Import Entity from src/types/kg/entity.types (the canonical Knowledge Graph shape). IEntityRepository no longer exports an Entity symbol.',
            },
          ],
        },
      ],
    },
  },

  // Node.js built-in modules must use the `node:` protocol specifier
  // (Sonar typescript:S7772). Scoped to src/ — the src/ tree was codemodded;
  // tests/ and scripts/ are intentionally out of scope for now. Because flat
  // config replaces — not merges — the same rule key, this block sets the
  // full src/** pattern list from SRC_RESTRICTED_IMPORT_PATTERNS (the base
  // block's patterns plus the builtin regex); the layout/ import-direction
  // block below spreads the same list, and so does the src/plugins/** block
  // (DW-235), which adds the plugin-boundary patterns on top.
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: SRC_RESTRICTED_IMPORT_PATTERNS },
      ],
    },
  },

  // Story 91.11 (AD-29): one generation port. Exempt only the port file that
  // owns the Ollama client and the constant module that owns the port number
  // (AIProviderManager.ts is the port too but needs no exemption). Must stay
  // ahead of the renderer window.kg block, which re-spreads the list.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/services/ai/OllamaProvider.ts',
      'src/services/ai/ollamaConfig.ts',
    ],
    rules: {
      'no-restricted-syntax': ['error', ...AD29_RESTRICTED_SYNTAX],
    },
  },

  // Story 80.1 (AD-28): services import no Electron. They emit graph changes
  // through the injected GraphChangePort; only src/electron/graphChange/
  // talks to webContents. The two listed files predate the rule (exit
  // condition: move them out of src/services/). Flat config replaces — not
  // merges — the rule for matched files, so this block re-includes the
  // src/** patterns. Pinned by tests/unit/architecture/services-no-electron-import.test.ts.
  {
    files: ['src/services/**/*.{ts,tsx}'],
    ignores: [
      'src/services/NetworkStatusService.ts',
      'src/services/update/SimpleVersionCheckService.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'electron',
              message:
                'Services import no Electron (AD-28). Emit graph changes through the injected GraphChangePort (src/services/kg/graphChange); Electron access belongs in src/electron/.',
            },
          ],
          patterns: [
            ...SRC_RESTRICTED_IMPORT_PATTERNS,
            {
              group: ['electron/*', '@electron/*'],
              message:
                'Services import no Electron (AD-28). Emit graph changes through the injected GraphChangePort (src/services/kg/graphChange).',
            },
          ],
        },
      ],
    },
  },

  // Story 86.8 (AR1): from src/renderer/src/ itself (App.tsx, main.tsx), a
  // bare `./hooks` IS the renderer hooks barrel, so these files also ban
  // the graph hooks through it. Flat config replaces — not merges — the
  // rule for matched files, so this block re-includes the src/** patterns.
  {
    files: ['src/renderer/src/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...SRC_RESTRICTED_IMPORT_PATTERNS,
            {
              regex: String.raw`^\./hooks${BARREL_INDEX_SUFFIX}`,
              importNames: GRAPH_HOOK_NAMES,
              message: GRAPH_HOOK_BARREL_MESSAGE,
            },
          ],
        },
      ],
    },
  },

  // Story 86.8 (AR1): inside hooks/ the barrels are reached as `.`, `..`,
  // `./domain` or `../domain` (and their `/index` forms), so files there
  // ban the graph hooks through those too. The barrels themselves are
  // exempt — `hooks/index.ts` re-exports `useGraphNavigation` from
  // './domain'. Flat config replaces — not merges — the rule for matched
  // files, so this block re-includes the src/** patterns.
  {
    files: ['src/renderer/src/hooks/**/*.{ts,tsx}'],
    ignores: [
      'src/renderer/src/hooks/index.ts',
      'src/renderer/src/hooks/domain/index.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...SRC_RESTRICTED_IMPORT_PATTERNS,
            HOOKS_INTERNAL_BARREL_PATTERN,
          ],
        },
      ],
    },
  },

  // Import direction (Story 86.3, AD-103): content never imports the shell.
  // `layout/` composes pages, graph-mode, components and stores; none of
  // them may import `layout/` back. Flat config replaces — not merges — the
  // rule for matched files, so this block re-includes the src/** patterns.
  {
    files: [
      'src/renderer/src/{pages,graph-mode,components,stores}/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [...SRC_RESTRICTED_IMPORT_PATTERNS, LAYOUT_IMPORT_PATTERN],
        },
      ],
    },
  },

  // One way out of Graph mode (Story 86.9, AD-116): the surfaces reachable in
  // Graph mode reach shell routes only through `navigateClassic`. Flat config
  // replaces — not merges — the rule for matched files, so each block
  // re-includes the src/** patterns and the ban its files already had: these
  // directories sit under the Story 86.3 layout/ block...
  {
    files: [
      'src/renderer/src/graph-mode/**/*.{ts,tsx}',
      'src/renderer/src/components/{CommandPalette,RelationshipGraph}/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: GRAPH_NAVIGATION_BANNED_PATHS,
          patterns: [
            ...SRC_RESTRICTED_IMPORT_PATTERNS,
            LAYOUT_IMPORT_PATTERN,
            NAVIGATION_HOOK_MODULE_PATTERN,
            NAVIGATION_HOOK_BARREL_PATTERN,
          ],
        },
      ],
    },
  },
  // ...the sidebar too, where Classic nav items stay <Link>s: useNavigate
  // only...
  {
    files: ['src/renderer/src/components/sidebar/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: USE_NAVIGATE_BANNED_PATHS,
          patterns: [...SRC_RESTRICTED_IMPORT_PATTERNS, LAYOUT_IMPORT_PATTERN],
        },
      ],
    },
  },
  // ...and useGraphNavigation under the Story 86.8 inside-hooks/ block.
  {
    files: ['src/renderer/src/hooks/domain/useGraphNavigation.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: GRAPH_NAVIGATION_BANNED_PATHS,
          patterns: [
            ...SRC_RESTRICTED_IMPORT_PATTERNS,
            HOOKS_INTERNAL_BARREL_PATTERN,
            NAVIGATION_HOOK_MODULE_PATTERN,
            NAVIGATION_HOOK_INTERNAL_BARREL_PATTERN,
          ],
        },
      ],
    },
  },

  // Local parity with the SonarCloud quality profile — rules that repeatedly
  // surfaced as Sonar "new issues" on PRs (S2933 prefer-readonly, S6582
  // prefer-optional-chain, S6571 redundant union members, S7781 replaceAll,
  // S7780 String.raw). Pre-existing violations are baselined in
  // eslint-suppressions.json (ESLint bulk suppressions): new code fails,
  // legacy debt is tolerated until touched. Most of the debt is
  // auto-fixable — pay it down in a dedicated hygiene PR with
  // `npx eslint src --fix` + `npm run lint:prune` (kept out of feature PRs
  // so the churn doesn't drag the diff-coverage gate). Deliberately NOT
  // mirrored: S7764 prefer-global-this (unicorn's autofix rewrites
  // `window.kg` → `globalThis.kg`, which breaks both the renderer IPC-gate
  // selector below and the preload typing) and the test-assertion rules
  // (tests/ is intentionally outside ESLint scope; Sonar remains the gate
  // there).
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/renderer/src/ui/shadcn/**/*'],
    plugins: {
      unicorn,
    },
    rules: {
      '@typescript-eslint/prefer-readonly': 'error',
      '@typescript-eslint/prefer-optional-chain': 'error',
      '@typescript-eslint/no-redundant-type-constituents': 'error',
      'unicorn/prefer-string-replace-all': 'error',
      'unicorn/prefer-string-raw': 'error',
    },
  },

  // Renderer IPC gate — renderer code must go through typed clients in
  // `src/renderer/src/ipc/*` instead of touching the preload-injected
  // `window.kg` API directly. Every call site (including the raw
  // `window.kg.invoke(channel, ...)` escape hatch) has to live inside the
  // typed-client layer so the channel name and shape stay in one place.
  // The `src/renderer/src/ipc/**` infrastructure is exempt so it can keep
  // wiring the typed clients onto `window.kg`.
  {
    files: ['src/renderer/src/**/*.{ts,tsx}'],
    ignores: [
      'src/renderer/src/ipc/**/*.{ts,tsx}',
      'src/renderer/src/**/__tests__/**',
      'src/renderer/src/**/*.test.{ts,tsx}',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "MemberExpression[object.type='MemberExpression'][object.object.name='window'][object.property.name='kg']",
          message:
            'Do not access window.kg.* directly from the renderer (including window.kg.invoke). Use a typed client from src/renderer/src/ipc/clients (createIPCClient / createDirectIPCClient), or add a new one if the channel is not yet covered. See MEMORY.md → "Typed IPC client required for all renderer calls".',
        },
        // Flat config replaces the rule for these files: keep the AD-29 gate.
        ...AD29_RESTRICTED_SYNTAX,
      ],
    },
  },

  // Stricter rules for renderer components
  {
    files: ['src/renderer/**/*.tsx'],
    rules: {
      'max-lines': [
        'error',
        { max: 400, skipComments: true, skipBlankLines: true },
      ],
      'max-lines-per-function': [
        'error',
        { max: 150, skipComments: true, skipBlankLines: true },
      ],
      'react/jsx-max-depth': ['error', { max: 8 }],
      complexity: ['error', { max: 15 }],
      'max-depth': ['error', { max: 5 }],
      'max-params': ['error', { max: 5 }],
    },
  },

  // Disable security false positives for Electron main process, backend files, and renderer utilities
  // These operations are legitimate and controlled in a desktop application context
  {
    files: [
      'src/electron/**/*.ts',
      'src/services/**/*.ts',
      'src/repositories/**/*.ts',
      'src/plugins/**/*.ts',
      'src/utils/**/*.ts',
      'src/database/**/*.ts',
      'src/scripts/**/*.ts',
      'src/renderer/src/utils/**/*.ts',
      'src/renderer/src/hooks/**/*.ts',
      'src/renderer/src/components/**/*.{ts,tsx}',
      'src/renderer/src/ui/**/*.{ts,tsx}',
      // Local eval runners (eval/**): dev tooling that reads its own fixtures
      // and writes its own output directory.
      'eval/**/*.ts',
    ],
    rules: {
      'security/detect-non-literal-fs-filename': 'off',
      'security/detect-object-injection': 'off',
      'security/detect-child-process': 'off',
      'security/detect-possible-timing-attacks': 'off',
    },
  },

  // Relaxed rules for shadcn components
  {
    files: ['src/renderer/src/ui/shadcn/**/*'],
    languageOptions: {
      parserOptions: {
        project: null,
      },
    },
    rules: {
      'max-lines': 'off',
      'max-lines-per-function': 'off',
      complexity: 'off',
      'max-depth': 'off',
      'max-params': 'off',
      'react/jsx-max-depth': 'off',
    },
  },

  // Relaxed rules for figma_make components
  {
    files: ['figma_make/**/*'],
    languageOptions: {
      parserOptions: {
        project: null,
      },
    },
    rules: {
      'max-lines': 'off',
      'max-lines-per-function': 'off',
      complexity: 'off',
      'max-depth': 'off',
      'max-params': 'off',
    },
  },

  // Relaxed rules for IPC handler registration files
  {
    files: ['src/electron/handlers/migrated/**/*', 'src/plugins/*/handlers/**/*'],
    rules: {
      'max-lines': ['error', { max: 600, skipComments: true, skipBlankLines: true }],
      'max-lines-per-function': ['error', { max: 600, skipComments: true, skipBlankLines: true }],
      'complexity': ['error', { max: 40 }],
      'sonarjs/cognitive-complexity': ['error', 15], // SonarCloud parity (was 40)
    },
  },

  // Plugin boundary enforcement — plugins must not import core services directly
  // src/plugins/core/** is exempt (it defines the plugin infrastructure)
  {
    files: ['src/plugins/**/*.{ts,tsx}'],
    ignores: ['src/plugins/core/**/*.{ts,tsx}'],
    rules: {
      // Merge base no-restricted-imports patterns with plugin boundary patterns
      // (flat config replaces — not merges — same rule key, so we must include both)
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            // The shared src/** patterns (legacy duplicates, the
            // IEntityRepository `Entity` ban, the graph-hooks barrel ban,
            // node: protocol, and any later addition) — DW-235.
            ...SRC_RESTRICTED_IMPORT_PATTERNS,
            {
              // Block absolute-path imports from core service/repo facades.
              // Relative imports (../../../services/...) are intentionally
              // allowed — connector plugins need shared utilities like
              // CompanyExtractionService, ContactSuggestionPipeline, and
              // scanning infrastructure. The boundary targets barrel imports
              // via absolute module paths, not file-level relative paths.
              group: ['**/src/services/**'],
              message:
                'Plugins must access core services through PluginContext, not direct imports. Only import type is allowed.',
              allowTypeImports: true,
            },
            {
              group: ['**/src/repositories/**'],
              message:
                'Plugins must not import core repositories directly. Use services via PluginContext.',
              allowTypeImports: true,
            },
            {
              group: ['**/utils/keychain*'],
              message:
                'Plugins must use ctx.secureStorage instead of importing keychain directly.',
            },
          ],
        },
      ],
      // NOTE: eslint-disable bypass blocking is handled by ESLint's built-in
      // reportUnusedDisableDirectives (enabled by default in flat config).
      // A no-restricted-syntax AST selector cannot match comment directives.
    },
  },

  // Relaxed rules for test files and scripts
  {
    files: ['src/scripts/**/*', 'src/database/seeds/**/*'],
    rules: {
      'max-lines-per-function': ['error', { max: 200, skipComments: true, skipBlankLines: true }],
      'complexity': ['error', { max: 20 }],
      'sonarjs/cognitive-complexity': ['error', 15], // SonarCloud parity (was 20)
      'no-console': 'off',
    },
  },

  // No directory-wide size/complexity relaxations. Pre-existing violations are
  // frozen per file in eslint-suppressions.json and may only shrink
  // (`npm run lint:prune`). Fix new code instead of widening a glob here.

  // Global ignores (replaces .eslintignore)
  {
    ignores: [
      '.worktrees/',
      '.worktrees/**/*',
      'figma_export/',
      'figma_export/**/*',
      'figma_make/',
      'figma_make/**/*',
      'cypress/',
      'cypress/**/*',
      'cypress.config.ts',
      'playwright-simple.config.ts',
      'dist*/',
      'dist-electron*/',
      'node_modules/',
      'coverage/',
      'out/',
      'public/',
      'scripts/',
      'tests/',
      '**/__tests__/**',
      '**/*.test.*',
      '**/*.js',
      'src/renderer/src/ui/shadcn/',
      'src/renderer/src/ui/shadcn/**/*',
      'debug/',
      'debug/**/*',
      'tools/',
      'tools/**/*',
      'vitest.shims.d.ts',
      '*.d.ts',
      'release/',
      'release/**/*',
      'src/database/migrations/',
      'src/database/migrations/**/*',
      'src/electron/preload',
      'src/electron/preload/**/*',
      'src/utils/validation.ts',
      'src/utils/test-utils.tsx',
      'my-docs/',
      'my-docs/**/*',
      'Personal CRM Knowledge Graph Application/',
      'Personal CRM Knowledge Graph Application/**/*',
      '.scratch/',
      '.scratch/**/*',
      'specs/',
      'specs/**/*',
      '.claude/',
      '.claude/**/*',
    ],
  },
];
