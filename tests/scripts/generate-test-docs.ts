#!/usr/bin/env npx ts-node
/**
 * Test Documentation Generator for PersonalFlow CRM
 *
 * Parses test files and generates comprehensive documentation including
 * test coverage, categories, and descriptions.
 *
 * Usage:
 *   npx ts-node tests/scripts/generate-test-docs.ts [options]
 *
 * Options:
 *   --output <file>     Output file (default: tests/TEST_CATALOG.md)
 *   --format <type>     Output format: markdown, html, json (default: markdown)
 *   --pattern <glob>    Test file pattern (default: tests/**\/*.test.ts)
 *   --include-code      Include code snippets in documentation
 *   --verbose           Show detailed progress
 *
 * Examples:
 *   npx ts-node tests/scripts/generate-test-docs.ts
 *   npx ts-node tests/scripts/generate-test-docs.ts --format html --output docs/tests.html
 *   npx ts-node tests/scripts/generate-test-docs.ts --include-code
 *
 * @module generate-test-docs
 */

import * as fs from 'fs';
import * as path from 'path';

// ============================================================================
// Types
// ============================================================================

interface TestCase {
  name: string;
  fullName: string;
  description?: string;
  tags: string[];
  async: boolean;
  skip: boolean;
  only: boolean;
  todo: boolean;
  concurrent: boolean;
  line: number;
  code?: string;
}

interface TestSuite {
  name: string;
  file: string;
  relativePath: string;
  description?: string;
  tests: TestCase[];
  nestedSuites: TestSuite[];
  beforeAll: boolean;
  afterAll: boolean;
  beforeEach: boolean;
  afterEach: boolean;
  tags: string[];
  line: number;
}

interface TestCategory {
  name: string;
  description: string;
  pattern: RegExp;
  suites: TestSuite[];
}

interface TestDocumentation {
  title: string;
  generatedAt: string;
  summary: {
    totalFiles: number;
    totalSuites: number;
    totalTests: number;
    skippedTests: number;
    todoTests: number;
    categories: { name: string; count: number }[];
  };
  categories: TestCategory[];
  fileIndex: { file: string; tests: number; suites: number }[];
}

interface GeneratorOptions {
  outputFile: string;
  format: 'markdown' | 'html' | 'json';
  pattern: string;
  includeCode: boolean;
  verbose: boolean;
}

// ============================================================================
// Test Categories
// ============================================================================

const TEST_CATEGORIES: Omit<TestCategory, 'suites'>[] = [
  {
    name: 'Unit Tests - Services',
    description: 'Unit tests for backend services and business logic',
    pattern: /tests\/unit\/(services|kg)\//,
  },
  {
    name: 'Unit Tests - Repositories',
    description: 'Unit tests for data access layer',
    pattern: /tests\/unit\/repositories\//,
  },
  {
    name: 'Unit Tests - Handlers',
    description: 'Unit tests for IPC handlers',
    pattern: /tests\/unit\/(handlers|ipc|electron)\//,
  },
  {
    name: 'Unit Tests - Components',
    description: 'Unit tests for React components',
    pattern: /tests\/unit\/(components|renderer\/components)\//,
  },
  {
    name: 'Unit Tests - Hooks',
    description: 'Unit tests for React hooks',
    pattern: /tests\/unit\/(hooks|renderer\/hooks)\//,
  },
  {
    name: 'Unit Tests - Utilities',
    description: 'Unit tests for utility functions',
    pattern: /tests\/unit\/(utils|helpers)\//,
  },
  {
    name: 'Integration Tests',
    description: 'Integration tests for cross-module functionality',
    pattern: /tests\/integration\//,
  },
  {
    name: 'E2E Tests',
    description: 'End-to-end tests for user workflows',
    pattern: /tests\/e2e\//,
  },
  {
    name: 'Performance Tests',
    description: 'Performance and load tests',
    pattern: /tests\/performance\//,
  },
  {
    name: 'Other Tests',
    description: 'Miscellaneous tests',
    pattern: /.*/,
  },
];

// ============================================================================
// File Parsing
// ============================================================================

function findTestFiles(pattern: string): string[] {
  const glob = require('glob');
  return glob.sync(pattern, { absolute: true });
}

function parseTestFile(filePath: string, includeCode: boolean): TestSuite[] {
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');
  const suites: TestSuite[] = [];
  const suiteStack: TestSuite[] = [];

  const relativePath = path.relative(process.cwd(), filePath);

  // Extract file-level description from JSDoc comment at top
  const fileDescMatch = content.match(/^\/\*\*[\s\S]*?\*\//);
  const fileDescription = fileDescMatch
    ? extractDescription(fileDescMatch[0])
    : undefined;

  // Parse line by line
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNumber = i + 1;

    // Match describe blocks
    const describeMatch = line.match(
      /\b(describe|test\.describe)(?:\.(skip|only|concurrent|sequential))?\s*\(\s*['"`](.+?)['"`]/
    );

    if (describeMatch) {
      const [, , modifier, name] = describeMatch;

      const suite: TestSuite = {
        name,
        file: filePath,
        relativePath,
        description: extractPrecedingComment(lines, i),
        tests: [],
        nestedSuites: [],
        beforeAll: false,
        afterAll: false,
        beforeEach: false,
        afterEach: false,
        tags: extractTags(name),
        line: lineNumber,
      };

      if (modifier === 'skip') {
        suite.tags.push('skip');
      }
      if (modifier === 'only') {
        suite.tags.push('only');
      }
      if (modifier === 'concurrent') {
        suite.tags.push('concurrent');
      }

      if (suiteStack.length > 0) {
        suiteStack[suiteStack.length - 1].nestedSuites.push(suite);
      } else {
        suites.push(suite);
      }

      suiteStack.push(suite);
    }

    // Match test/it blocks
    const testMatch = line.match(
      /\b(it|test)(?:\.(skip|only|concurrent|todo|fails))?\s*\(\s*['"`](.+?)['"`]/
    );

    if (testMatch && suiteStack.length > 0) {
      const [, , modifier, name] = testMatch;

      const test: TestCase = {
        name,
        fullName: [...suiteStack.map((s) => s.name), name].join(' > '),
        description: extractPrecedingComment(lines, i),
        tags: extractTags(name),
        async: line.includes('async'),
        skip: modifier === 'skip',
        only: modifier === 'only',
        todo: modifier === 'todo',
        concurrent: modifier === 'concurrent',
        line: lineNumber,
      };

      if (includeCode) {
        test.code = extractTestCode(lines, i);
      }

      suiteStack[suiteStack.length - 1].tests.push(test);
    }

    // Match lifecycle hooks
    if (suiteStack.length > 0) {
      const currentSuite = suiteStack[suiteStack.length - 1];
      if (line.includes('beforeAll(')) currentSuite.beforeAll = true;
      if (line.includes('afterAll(')) currentSuite.afterAll = true;
      if (line.includes('beforeEach(')) currentSuite.beforeEach = true;
      if (line.includes('afterEach(')) currentSuite.afterEach = true;
    }

    // Match closing braces to pop suite stack
    // This is a simplified approach - a proper parser would be more accurate
    if (line.match(/^\s*\}\s*\)/)) {
      if (suiteStack.length > 0) {
        suiteStack.pop();
      }
    }
  }

  // If no suites found, create a virtual suite for the file
  if (suites.length === 0) {
    const tests: TestCase[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const testMatch = line.match(
        /\b(it|test)(?:\.(skip|only|concurrent|todo))?\s*\(\s*['"`](.+?)['"`]/
      );

      if (testMatch) {
        const [, , modifier, name] = testMatch;
        tests.push({
          name,
          fullName: name,
          description: extractPrecedingComment(lines, i),
          tags: extractTags(name),
          async: line.includes('async'),
          skip: modifier === 'skip',
          only: modifier === 'only',
          todo: modifier === 'todo',
          concurrent: modifier === 'concurrent',
          line: i + 1,
          code: includeCode ? extractTestCode(lines, i) : undefined,
        });
      }
    }

    if (tests.length > 0) {
      suites.push({
        name: path.basename(filePath, path.extname(filePath)),
        file: filePath,
        relativePath,
        description: fileDescription,
        tests,
        nestedSuites: [],
        beforeAll: content.includes('beforeAll('),
        afterAll: content.includes('afterAll('),
        beforeEach: content.includes('beforeEach('),
        afterEach: content.includes('afterEach('),
        tags: [],
        line: 1,
      });
    }
  }

  return suites;
}

function extractDescription(jsdoc: string): string | undefined {
  const descMatch = jsdoc.match(
    /@description\s+(.+?)(?:\n\s*\*\s*@|\n\s*\*\/)/s
  );
  if (descMatch) return descMatch[1].trim();

  // Try to extract first paragraph
  const lines = jsdoc
    .split('\n')
    .map((l) => l.replace(/^\s*\*\s?/, '').trim())
    .filter((l) => l && !l.startsWith('@') && l !== '/**' && l !== '*/');

  return lines.length > 0 ? lines.join(' ').trim() : undefined;
}

function extractPrecedingComment(
  lines: string[],
  lineIndex: number
): string | undefined {
  // Look for a comment in the 3 lines before the test
  for (let i = lineIndex - 1; i >= Math.max(0, lineIndex - 3); i--) {
    const line = lines[i].trim();

    // Single line comment
    if (line.startsWith('//')) {
      return line.replace(/^\/\/\s*/, '');
    }

    // End of block comment
    if (line.endsWith('*/')) {
      // Find start of block comment
      for (let j = i; j >= Math.max(0, i - 10); j--) {
        if (lines[j].includes('/*')) {
          const comment = lines
            .slice(j, i + 1)
            .map((l) =>
              l.replace(/^\s*\/?\*+\s?/, '').replace(/\s*\*+\/?\s*$/, '')
            )
            .filter((l) => l && !l.startsWith('@'))
            .join(' ')
            .trim();
          return comment || undefined;
        }
      }
    }
  }

  return undefined;
}

function extractTags(name: string): string[] {
  const tags: string[] = [];

  // Extract [tag] patterns
  const tagMatches = name.match(/\[([^\]]+)\]/g);
  if (tagMatches) {
    tagMatches.forEach((tag) => {
      tags.push(tag.replace(/[\[\]]/g, '').toLowerCase());
    });
  }

  // Infer tags from keywords
  const keywords: Record<string, string> = {
    should: 'behavior',
    'edge case': 'edge-case',
    error: 'error-handling',
    validation: 'validation',
    async: 'async',
    performance: 'performance',
    security: 'security',
    accessibility: 'a11y',
    regression: 'regression',
  };

  const lowerName = name.toLowerCase();
  Object.entries(keywords).forEach(([keyword, tag]) => {
    if (lowerName.includes(keyword) && !tags.includes(tag)) {
      tags.push(tag);
    }
  });

  return tags;
}

function extractTestCode(lines: string[], startLine: number): string {
  let braceCount = 0;
  let started = false;
  const codeLines: string[] = [];

  for (let i = startLine; i < lines.length && i < startLine + 50; i++) {
    const line = lines[i];
    codeLines.push(line);

    for (const char of line) {
      if (char === '{' || char === '(') {
        braceCount++;
        started = true;
      }
      if (char === '}' || char === ')') {
        braceCount--;
      }
    }

    if (started && braceCount === 0) {
      break;
    }
  }

  return codeLines.join('\n');
}

// ============================================================================
// Documentation Generation
// ============================================================================

function categorizeTests(suites: TestSuite[]): TestCategory[] {
  const categories: TestCategory[] = TEST_CATEGORIES.map((c) => ({
    ...c,
    suites: [],
  }));

  for (const suite of suites) {
    let categorized = false;
    for (const category of categories) {
      if (
        category.pattern.test(suite.relativePath) &&
        category.name !== 'Other Tests'
      ) {
        category.suites.push(suite);
        categorized = true;
        break;
      }
    }

    if (!categorized) {
      categories[categories.length - 1].suites.push(suite);
    }
  }

  return categories.filter((c) => c.suites.length > 0);
}

function countTests(suite: TestSuite): number {
  return (
    suite.tests.length +
    suite.nestedSuites.reduce((sum, s) => sum + countTests(s), 0)
  );
}

function countSkipped(suite: TestSuite): number {
  return (
    suite.tests.filter((t) => t.skip).length +
    suite.nestedSuites.reduce((sum, s) => sum + countSkipped(s), 0)
  );
}

function countTodo(suite: TestSuite): number {
  return (
    suite.tests.filter((t) => t.todo).length +
    suite.nestedSuites.reduce((sum, s) => sum + countTodo(s), 0)
  );
}

function generateDocumentation(
  suites: TestSuite[],
  options: GeneratorOptions
): TestDocumentation {
  const categories = categorizeTests(suites);

  const totalTests = suites.reduce((sum, s) => sum + countTests(s), 0);
  const skippedTests = suites.reduce((sum, s) => sum + countSkipped(s), 0);
  const todoTests = suites.reduce((sum, s) => sum + countTodo(s), 0);

  return {
    title: 'PersonalFlow CRM - Test Documentation',
    generatedAt: new Date().toISOString(),
    summary: {
      totalFiles: suites.length,
      totalSuites: suites.reduce(
        (sum, s) => sum + 1 + s.nestedSuites.length,
        0
      ),
      totalTests,
      skippedTests,
      todoTests,
      categories: categories.map((c) => ({
        name: c.name,
        count: c.suites.reduce((sum, s) => sum + countTests(s), 0),
      })),
    },
    categories,
    fileIndex: suites.map((s) => ({
      file: s.relativePath,
      tests: countTests(s),
      suites: 1 + s.nestedSuites.length,
    })),
  };
}

// ============================================================================
// Output Formatters
// ============================================================================

function formatSuiteMarkdown(suite: TestSuite, depth: number = 0): string[] {
  const lines: string[] = [];
  const indent = '  '.repeat(depth);
  const heading = '#'.repeat(Math.min(depth + 3, 6));

  lines.push(`\n${heading} ${suite.name}\n`);

  if (suite.description) {
    lines.push(`${suite.description}\n`);
  }

  // Lifecycle hooks
  const hooks: string[] = [];
  if (suite.beforeAll) hooks.push('beforeAll');
  if (suite.afterAll) hooks.push('afterAll');
  if (suite.beforeEach) hooks.push('beforeEach');
  if (suite.afterEach) hooks.push('afterEach');

  if (hooks.length > 0) {
    lines.push(`_Lifecycle hooks: ${hooks.join(', ')}_\n`);
  }

  // Tests
  if (suite.tests.length > 0) {
    lines.push('| Status | Test | Tags |');
    lines.push('|--------|------|------|');

    suite.tests.forEach((test) => {
      let status = '✅';
      if (test.skip) status = '⏭️';
      if (test.todo) status = '📝';
      if (test.only) status = '🎯';

      const tags =
        test.tags.length > 0 ? test.tags.map((t) => `\`${t}\``).join(' ') : '-';
      lines.push(`| ${status} | ${test.name} | ${tags} |`);
    });

    lines.push('');
  }

  // Nested suites
  suite.nestedSuites.forEach((nested) => {
    lines.push(...formatSuiteMarkdown(nested, depth + 1));
  });

  return lines;
}

function formatMarkdown(doc: TestDocumentation): string {
  const lines: string[] = [];

  // Header
  lines.push(`# ${doc.title}\n`);
  lines.push(`_Generated: ${new Date(doc.generatedAt).toLocaleString()}_\n`);

  // Table of Contents
  lines.push('## Table of Contents\n');
  lines.push('- [Summary](#summary)');
  doc.categories.forEach((cat) => {
    const anchor = cat.name.toLowerCase().replace(/\s+/g, '-');
    lines.push(`- [${cat.name}](#${anchor})`);
  });
  lines.push('- [File Index](#file-index)');
  lines.push('');

  // Summary
  lines.push('## Summary\n');
  lines.push('| Metric | Count |');
  lines.push('|--------|-------|');
  lines.push(`| Test Files | ${doc.summary.totalFiles} |`);
  lines.push(`| Test Suites | ${doc.summary.totalSuites} |`);
  lines.push(`| Total Tests | ${doc.summary.totalTests} |`);
  lines.push(`| Skipped Tests | ${doc.summary.skippedTests} |`);
  lines.push(`| TODO Tests | ${doc.summary.todoTests} |`);
  lines.push('');

  // Category breakdown
  lines.push('### Tests by Category\n');
  lines.push('| Category | Tests |');
  lines.push('|----------|-------|');
  doc.summary.categories.forEach((cat) => {
    lines.push(`| ${cat.name} | ${cat.count} |`);
  });
  lines.push('');

  // Categories
  doc.categories.forEach((category) => {
    lines.push(`## ${category.name}\n`);
    lines.push(`${category.description}\n`);

    category.suites.forEach((suite) => {
      lines.push(...formatSuiteMarkdown(suite));
    });
  });

  // File Index
  lines.push('## File Index\n');
  lines.push('| File | Tests | Suites |');
  lines.push('|------|-------|--------|');
  doc.fileIndex.forEach((f) => {
    lines.push(`| \`${f.file}\` | ${f.tests} | ${f.suites} |`);
  });
  lines.push('');

  return lines.join('\n');
}

function formatHtml(doc: TestDocumentation): string {
  const markdown = formatMarkdown(doc);

  // Simple HTML wrapper - in production, use a proper markdown-to-html converter
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${doc.title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 1200px; margin: 0 auto; padding: 20px; }
    h1 { color: #333; border-bottom: 2px solid #eee; padding-bottom: 10px; }
    h2 { color: #444; margin-top: 30px; }
    h3 { color: #555; }
    table { border-collapse: collapse; width: 100%; margin: 15px 0; }
    th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
    th { background: #f5f5f5; }
    tr:nth-child(even) { background: #fafafa; }
    code { background: #f4f4f4; padding: 2px 6px; border-radius: 3px; }
    pre { background: #f4f4f4; padding: 15px; border-radius: 5px; overflow-x: auto; }
    .status { font-size: 1.2em; }
    em { color: #666; }
  </style>
</head>
<body>
  <pre>${markdown.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre>
</body>
</html>`;
}

function formatJson(doc: TestDocumentation): string {
  return JSON.stringify(doc, null, 2);
}

// ============================================================================
// CLI Argument Parsing
// ============================================================================

function parseArgs(): GeneratorOptions {
  const args = process.argv.slice(2);
  const options: GeneratorOptions = {
    outputFile: 'tests/TEST_CATALOG.md',
    format: 'markdown',
    pattern: 'tests/**/*.{test,spec}.{ts,tsx}',
    includeCode: false,
    verbose: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    switch (arg) {
      case '--output':
        options.outputFile = args[++i];
        break;
      case '--format':
        options.format = args[++i] as GeneratorOptions['format'];
        break;
      case '--pattern':
        options.pattern = args[++i];
        break;
      case '--include-code':
        options.includeCode = true;
        break;
      case '--verbose':
        options.verbose = true;
        break;
      case '--help':
        printHelp();
        process.exit(0);
        break;
    }
  }

  // Adjust output file extension based on format
  if (options.format === 'html' && options.outputFile.endsWith('.md')) {
    options.outputFile = options.outputFile.replace('.md', '.html');
  }
  if (options.format === 'json' && options.outputFile.endsWith('.md')) {
    options.outputFile = options.outputFile.replace('.md', '.json');
  }

  return options;
}

function printHelp(): void {
  console.log(`
Test Documentation Generator for PersonalFlow CRM

Usage:
  npx ts-node tests/scripts/generate-test-docs.ts [options]

Options:
  --output <file>     Output file (default: tests/TEST_CATALOG.md)
  --format <type>     Output format: markdown, html, json (default: markdown)
  --pattern <glob>    Test file pattern (default: tests/**/*.test.ts)
  --include-code      Include code snippets in documentation
  --verbose           Show detailed progress
  --help              Show this help message

Examples:
  npx ts-node tests/scripts/generate-test-docs.ts
  npx ts-node tests/scripts/generate-test-docs.ts --format html --output docs/tests.html
  npx ts-node tests/scripts/generate-test-docs.ts --include-code
`);
}

// ============================================================================
// Main Entry Point
// ============================================================================

async function main(): Promise<void> {
  try {
    const options = parseArgs();

    console.log('\n📚 Test Documentation Generator\n');
    console.log(`Configuration:`);
    console.log(`  Pattern: ${options.pattern}`);
    console.log(`  Output:  ${options.outputFile}`);
    console.log(`  Format:  ${options.format}`);
    console.log('');

    // Find test files
    console.log('🔍 Finding test files...');
    const testFiles = findTestFiles(options.pattern);
    console.log(`   Found ${testFiles.length} test files\n`);

    // Parse test files
    console.log('📖 Parsing tests...');
    const allSuites: TestSuite[] = [];

    for (let i = 0; i < testFiles.length; i++) {
      const file = testFiles[i];
      if (options.verbose) {
        console.log(`   ${i + 1}/${testFiles.length}: ${path.basename(file)}`);
      }

      const suites = parseTestFile(file, options.includeCode);
      allSuites.push(...suites);
    }

    console.log(`   Parsed ${allSuites.length} test suites\n`);

    // Generate documentation
    console.log('📝 Generating documentation...');
    const documentation = generateDocumentation(allSuites, options);

    // Format output
    let output: string;
    switch (options.format) {
      case 'html':
        output = formatHtml(documentation);
        break;
      case 'json':
        output = formatJson(documentation);
        break;
      default:
        output = formatMarkdown(documentation);
    }

    // Write to file
    fs.writeFileSync(options.outputFile, output);

    console.log(`\n✅ Documentation generated!\n`);
    console.log(`   Output: ${options.outputFile}`);
    console.log(`   Total files: ${documentation.summary.totalFiles}`);
    console.log(`   Total tests: ${documentation.summary.totalTests}`);
    console.log(`   Categories: ${documentation.categories.length}`);
    console.log('');
  } catch (error) {
    console.error('❌ Generation failed:', error);
    process.exit(1);
  }
}

// Export for programmatic use
export { TestDocumentation, GeneratorOptions, TestSuite, TestCase };

// Run if executed directly
if (require.main === module) {
  main();
}
