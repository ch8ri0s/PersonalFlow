// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.11 (AD-29) — one port talks to Ollama.
 *
 * Outside the port file that owns the client (`OllamaProvider.ts`) and the
 * constant module (`ollamaConfig.ts`), shipped code may not import
 * `ollama`, `ai-sdk-ollama`, `@ai-sdk/*` or the bundled
 * `TextGenerationService`, build a `'text-generation'` pipeline or hard-code
 * the Ollama port `11434`.
 *
 * 1. ESLint pin: `eslint.config.js` (`AD29_RESTRICTED_SYNTAX`) reports every
 *    banned form as an error in every src/ block region, including the
 *    renderer block that re-spreads the list. Removing or loosening the rule
 *    fails here.
 * 2. Tree scan: ESLint does not lint `.js`, preload, migrations or
 *    `extensions/**`, so every shipped file under `src/**` and
 *    `extensions/**` is parsed with the TypeScript compiler (comments are
 *    not tokens, so a doc-comment mention is allowed). Allowances mirror the
 *    commented `eslint-disable-next-line` lines (DW-1250) and fail when they
 *    no longer match anything.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { ESLint } from 'eslint';
import { join, relative, sep } from 'path';
import * as ts from 'typescript';
import { walkFiles, readFileUtf8, fileExists } from './_helpers/walkFiles';

const REPO_ROOT = join(__dirname, '../../..');
const AD29 = 'AD-29';

// ---------------------------------------------------------------------------
// 1. ESLint pin
// ---------------------------------------------------------------------------

const BANNED_LINES = [
  "import { Ollama } from 'ollama';",
  "import { createOllama } from 'ai-sdk-ollama';",
  "import { openai } from '@ai-sdk/openai';",
  "import type { TextGenerationService } from '../kg/transformers/text/TextGenerationService';",
  "export * from 'ollama/browser';",
  "export { x } from './text/TextGenerationService.js';",
  "const dyn = await import('ai-sdk-ollama');",
  "const req = require('@ai-sdk/anthropic');",
  "import legacy = require('ollama');",
  "import { generateText } from 'ai';",
  "const aiSub = await import('ai/rsc');",
  "const task = 'text-generation';",
  'const taskTpl = `text-generation`;',
  "const task2 = 'text2text-generation';",
  'const port = 11434;',
  'const portSep = 11_434;',
  "const url = 'http://127.0.0.1:11434';",
  'const urlTpl = `http://${host}:11434/api`;',
];
const ALLOWED_LINES = [
  '// TextGenerationService, text-generation and 11434 in a comment are fine.',
  "const mode = 'ollama';",
  "import * as nodePath from 'path';",
  "import { helper } from 'ai-utils';",
  "import { local } from './ai';",
  "const id = 'ID-114345';",
  'const big = 214340;',
];
const PROBE = [
  ...BANNED_LINES,
  ...ALLOWED_LINES,
  'export const probe = [nodePath, mode];',
  '',
].join('\n');
const BANNED_LINE_NUMBERS = BANNED_LINES.map((_, i) => i + 1);

let eslint: ESLint;

async function lint(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath });
  const messages = result!.messages;
  // A globally ignored path yields only a "File ignored" warning: fail loudly
  // instead of passing vacuously.
  expect(messages.some((m) => /File ignored/.test(m.message))).toBe(false);
  return messages;
}

function ad29Messages(messages: Awaited<ReturnType<typeof lint>>) {
  return messages.filter(
    (m) => m.ruleId === 'no-restricted-syntax' && m.message.includes(AD29)
  );
}

describe('AD-29: one generation port (ESLint pin)', () => {
  beforeAll(() => {
    eslint = new ESLint({ cwd: REPO_ROOT });
  });

  it.each([
    'src/services/kg/TransactionManager.ts',
    'src/services/ai/AIProviderManager.ts',
    'src/main/aiProcess.ts',
    'src/electron/serviceInitialization.ts',
    'src/mcp/consent.ts',
    'src/plugins/gmail/services/GmailScanLlmFallback.ts',
    'src/renderer/src/ipc/chatClient.ts',
    'src/renderer/src/hooks/useConsent.ts',
    'src/electron/handlers/migrated/ChatHandlerRuntime.ts',
  ])(
    'AC1: every banned form is an error in %s',
    { timeout: 120_000 },
    async (filePath) => {
      expect(fileExists(join(REPO_ROOT, filePath))).toBe(true);
      const messages = ad29Messages(await lint(PROBE, filePath));

      expect(messages.map((m) => m.line)).toEqual(BANNED_LINE_NUMBERS);
      expect(messages.every((m) => m.severity === 2)).toBe(true);
    }
  );

  it(
    'AC1: the renderer block keeps both the window.kg gate and the AD-29 list',
    { timeout: 120_000 },
    async () => {
      const code = `${PROBE}window.kg.entity.list();\n`;
      const messages = await lint(code, 'src/renderer/src/App.tsx');

      expect(ad29Messages(messages).map((m) => m.line)).toEqual(
        BANNED_LINE_NUMBERS
      );
      expect(
        messages.some(
          (m) =>
            m.ruleId === 'no-restricted-syntax' &&
            m.message.includes('window.kg')
        )
      ).toBe(true);
    }
  );

  it.each([
    'src/services/ai/OllamaProvider.ts',
    'src/services/ai/ollamaConfig.ts',
  ])(
    'the port / constant module %s is exempt from AD-29 and keeps other rules',
    { timeout: 120_000 },
    async (filePath) => {
      expect(fileExists(join(REPO_ROOT, filePath))).toBe(true);
      const messages = await lint(PROBE, filePath);

      expect(ad29Messages(messages)).toEqual([]);
      expect(
        messages.some(
          (m) =>
            m.ruleId === 'no-restricted-imports' &&
            m.message.includes('node: protocol')
        )
      ).toBe(true);
    }
  );
});

// ---------------------------------------------------------------------------
// 2. Tree scan
// ---------------------------------------------------------------------------

type Kind = 'import' | 'text-generation' | 'port';
interface Finding {
  file: string;
  kind: Kind;
  text: string;
  line: number;
}

/** Same module set as `AD29_MODULE_REGEX` in eslint.config.js. */
const BANNED_MODULE =
  /^(?:(?:ollama|ai-sdk-ollama|ai)(?:\/.*)?|@ai-sdk\/.*|(?:.*\/)?TextGenerationService(?:\.[cm]?[jt]sx?)?)$/;
const PORT = '11434';
/** The port on digit boundaries: `'ID-114345'` or `214340` do not count. */
const PORT_IN_TEXT = /(?<!\d)11434(?!\d)/;
/** Bundled generation pipeline tasks. */
const PIPELINE_TASK = /^(?:text2text|text)-generation$/;

const SCAN_ROOTS = ['src', 'extensions'];
const SCAN_EXTENSION = /\.(?:tsx?|jsx?|mjs|cjs|mts|cts|json)$/;
const isTestOrFixture = (rel: string) =>
  /(?:^|\/)(?:__tests__|__mocks__|__fixtures__|fixtures)\//.test(rel) ||
  /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(rel);

/** The port file and the constant module (mirror the ESLint ignores). */
const EXEMPT_FILES = [
  'src/services/ai/OllamaProvider.ts',
  'src/services/ai/ollamaConfig.ts',
];

/**
 * Bundled generation kept on purpose until Epic 94 / Story 91.6 retire it
 * (DW-1250). Each entry mirrors a commented `eslint-disable-next-line`.
 */
const ALLOWANCES: ReadonlyArray<Omit<Finding, 'line'>> = [
  {
    file: 'src/services/kg/transformers/TransformersFacade.ts',
    kind: 'import',
    text: './text/TextGenerationService',
  },
  {
    file: 'src/services/kg/transformers/pipeline/TransformersPipelineManager.ts',
    kind: 'text-generation',
    text: 'text-generation',
  },
];

function scriptKind(path: string): ts.ScriptKind {
  if (path.endsWith('.json')) return ts.ScriptKind.JSON;
  if (path.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (/\.[cm]?ts$/.test(path)) return ts.ScriptKind.TS;
  if (path.endsWith('.jsx')) return ts.ScriptKind.JSX;
  return ts.ScriptKind.JS;
}

function moduleSpecifierOf(node: ts.Node): ts.Expression | undefined {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    return node.moduleSpecifier;
  }
  if (
    ts.isImportEqualsDeclaration(node) &&
    ts.isExternalModuleReference(node.moduleReference)
  ) {
    return node.moduleReference.expression;
  }
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
    return node.argument.literal as ts.Expression;
  }
  if (
    ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
  ) {
    return node.arguments[0];
  }
  return undefined;
}

/** Every AD-29 finding in one source text. */
function scanSource(file: string, text: string): Finding[] {
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(file)
  );
  const findings: Finding[] = [];
  const add = (node: ts.Node, kind: Kind, value: string) =>
    findings.push({
      file,
      kind,
      text: value,
      line:
        source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
    });

  const visit = (node: ts.Node): void => {
    const specifier = moduleSpecifierOf(node);
    if (
      specifier &&
      ts.isStringLiteralLike(specifier) &&
      BANNED_MODULE.test(specifier.text)
    ) {
      add(specifier, 'import', specifier.text);
    }
    if (ts.isStringLiteralLike(node)) {
      if (PIPELINE_TASK.test(node.text))
        add(node, 'text-generation', node.text);
      if (PORT_IN_TEXT.test(node.text)) add(node, 'port', node.text);
    } else if (
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      if (PORT_IN_TEXT.test(node.text)) add(node, 'port', node.text);
    } else if (ts.isNumericLiteral(node) || ts.isBigIntLiteral(node)) {
      const value = node.text.split('_').join('').replace(/n$/, '');
      if (Number(value) === Number(PORT)) add(node, 'port', node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return findings;
}

function shippedFiles(): string[] {
  return SCAN_ROOTS.flatMap((root) =>
    walkFiles(join(REPO_ROOT, root), (name) => SCAN_EXTENSION.test(name))
  )
    .map((abs) => relative(REPO_ROOT, abs).split(sep).join('/'))
    .filter((rel) => !rel.includes('/node_modules/') && !isTestOrFixture(rel));
}

const sameAs = (a: Omit<Finding, 'line'>) => (b: Omit<Finding, 'line'>) =>
  a.file === b.file && a.kind === b.kind && a.text === b.text;

describe('AD-29: one generation port (tree scan)', () => {
  it('the scanner catches every banned form and ignores comments and look-alikes', () => {
    const findings = scanSource('probe.ts', PROBE);

    expect(findings.map((f) => [f.line, f.kind])).toEqual([
      [1, 'import'],
      [2, 'import'],
      [3, 'import'],
      [4, 'import'],
      [5, 'import'],
      [6, 'import'],
      [7, 'import'],
      [8, 'import'],
      [9, 'import'],
      [10, 'import'],
      [11, 'import'],
      [12, 'text-generation'],
      [13, 'text-generation'],
      [14, 'text-generation'],
      [15, 'port'],
      [16, 'port'],
      [17, 'port'],
      [18, 'port'],
    ]);
    expect(
      scanSource(
        'probe.json',
        '{ "ollama": { "url": "http://localhost:11434" } }'
      )
    ).toMatchObject([{ kind: 'port' }]);
    expect(
      scanSource('probe.tsx', 'export const P = () => <p>Port 11434</p>;')
    ).toMatchObject([{ kind: 'port' }]);
  });

  it(
    'AC1: no shipped file outside the port and the constant module carries a banned form',
    { timeout: 120_000 },
    () => {
      const files = shippedFiles();
      // The walk bypasses the fs mock; prove it really saw the tree, including
      // files ESLint never lints.
      for (const seen of [
        ...EXEMPT_FILES,
        'extensions/linkedin/manifest.json',
      ]) {
        expect(files).toContain(seen);
      }
      expect(
        files.some((f) => f.startsWith('extensions/') && f.endsWith('.js'))
      ).toBe(true);

      const findings = files
        .filter((file) => !EXEMPT_FILES.includes(file))
        .flatMap((file) =>
          scanSource(file, readFileUtf8(join(REPO_ROOT, file)))
        );

      const offenders = findings.filter((f) => !ALLOWANCES.some(sameAs(f)));
      expect(
        offenders.map(
          (f) => `${f.file}:${f.line} ${f.kind} ${JSON.stringify(f.text)}`
        )
      ).toEqual([]);

      // A stale allowance (the line was removed or changed) must be dropped.
      const stale = ALLOWANCES.filter((a) => !findings.some(sameAs(a)));
      expect(stale).toEqual([]);
    }
  );

  it(
    'AC1: each allowance is a commented eslint-disable naming DW-1250',
    { timeout: 120_000 },
    () => {
      for (const allowance of ALLOWANCES) {
        const lines = readFileUtf8(join(REPO_ROOT, allowance.file)).split('\n');
        const at = scanSource(allowance.file, lines.join('\n')).find(
          sameAs(allowance)
        );
        expect(at).toBeDefined();
        const previous = lines[at!.line - 2] ?? '';
        expect(previous).toMatch(
          /\/\/ eslint-disable-next-line no-restricted-syntax -- AD-29: .*DW-1250/
        );
      }
    }
  );
});
