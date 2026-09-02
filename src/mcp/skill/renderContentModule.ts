// SPDX-License-Identifier: EUPL-1.2
/**
 * Emits `skillContent.ts` — the generated SKILL.md as a compiled module.
 *
 * ## Why the document is embedded rather than read from disk
 *
 * `tsc` does not copy `.md` files, and the packaged app bundle is read-only and
 * code-signed, so a runtime `readFileSync` of SKILL.md would work in dev and
 * fail in production — the worst shape of bug. Compiling the text into
 * `dist-mcp` as a module sidesteps electron-builder asset configuration
 * entirely.
 *
 * The string is emitted with `JSON.stringify`, not a template literal: SKILL.md
 * is markdown full of backticks and `${...}` is ordinary prose, both of which
 * would break — or silently interpolate into — a template literal.
 */

/** Header marking the file as generated, so nobody hand-edits it. */
const BANNER = `// SPDX-License-Identifier: EUPL-1.2
/**
 * GENERATED FILE — DO NOT EDIT.
 *
 * Produced from \`SKILL.template.md\` + the live MCP tool catalog by
 * \`npm run mcp:skill:gen\`. \`tests/unit/mcp/skill/skillSync.test.ts\` fails if
 * this drifts from the catalog.
 */
`;

export function renderContentModule(markdown: string): string {
  return `${BANNER}\nexport const SKILL_MD = ${JSON.stringify(markdown)};\n`;
}
