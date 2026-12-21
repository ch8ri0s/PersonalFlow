// SPDX-License-Identifier: EUPL-1.2
/**
 * Renders SKILL.template.md into the committed SKILL.md.
 *
 * Pure function of (template, catalog, options): the sync test regenerates and
 * compares bytes, so any ordering that depended on registration order would
 * turn that guard into a coin flip. Tools are therefore sorted by name and
 * prompts by (plugin, name) rather than left in collection order.
 */

import type {
  SkillCatalog,
  SkillTool,
  SkillPrompt,
  SkillRefusal,
} from './collectSkillCatalog';

export interface RenderOptions {
  /** Version stamped into the skill frontmatter. */
  version: string;
}

/** Escape the cell separator so a description can never break the table. */
function cell(text: string): string {
  return (
    text
      .replaceAll('|', String.raw`\|`)
      // `\s+`, not `\s*\n\s*`: `\s` already matches `\n`, so the latter can split
      // a single whitespace run many ways — super-linear backtracking on long
      // runs. Collapsing every run is also what a one-line table cell wants.
      .replaceAll(/\s+/g, ' ')
      .trim()
  );
}

/** Explicit codepoint comparison: see `byPluginThenName`. */
function byName(a: { name: string }, b: { name: string }): number {
  if (a.name === b.name) return 0;
  return a.name < b.name ? -1 : 1;
}

function byPluginThenName(
  a: { plugin: string; name: string },
  b: { plugin: string; name: string }
): number {
  // Explicit codepoint comparison: `localeCompare` is locale-sensitive and
  // would make the committed artifact depend on the generating machine.
  if (a.plugin !== b.plugin) return a.plugin < b.plugin ? -1 : 1;
  if (a.name === b.name) return 0;
  return a.name < b.name ? -1 : 1;
}

function toolTable(tools: SkillTool[]): string {
  const rows = [...tools]
    .sort(byName)
    .map((t) => `| \`${t.name}\` | ${t.class} | ${cell(t.description)} |`);

  return ['| Tool | Access | Description |', '|---|---|---|', ...rows].join(
    '\n'
  );
}

function promptTable(prompts: SkillPrompt[]): string {
  const rows = [...prompts]
    .sort(byPluginThenName)
    .map((p) => `| \`${p.name}\` | ${cell(p.description ?? '')} |`);

  return ['| Prompt | Description |', '|---|---|', ...rows].join('\n');
}

function refusalTable(refusals: SkillRefusal[]): string {
  const rows = [...refusals]
    .sort((a, b) => byName({ name: a.code }, { name: b.code }))
    .map((r) => `| \`${r.code}\` | ${cell(r.message)} |`);

  return ['| Code | What PersonalFLOW tells you |', '|---|---|', ...rows].join(
    '\n'
  );
}

export function renderSkill(
  template: string,
  catalog: SkillCatalog,
  options: RenderOptions
): string {
  const substitutions: Record<string, string> = {
    VERSION: options.version,
    TOOL_TABLE: toolTable(catalog.tools),
    PROMPT_TABLE: promptTable(catalog.prompts),
    REFUSAL_TABLE: refusalTable(catalog.refusals),
    TOOL_COUNT: String(catalog.tools.length),
  };

  const rendered = template.replaceAll(
    /\{\{([A-Z_]+)\}\}/g,
    (whole, key: string) =>
      Object.hasOwn(substitutions, key)
        ? // eslint-disable-next-line security/detect-object-injection -- key is /[A-Z_]+/ and Object.hasOwn-checked against a literal map
          substitutions[key]
        : whole
  );

  // Prettier rewrites `{{VERSION}}` inside YAML frontmatter to `{ { VERSION } }`,
  // which silently stops matching the substitution pattern above — the document
  // then ships with braces where the version belongs. SKILL.template.md is in
  // .prettierignore for this reason; this check is the backstop if that entry
  // is ever removed.
  const mangled = /\{\s+\{\s*[A-Z_]+\s*\}\s+\}/.exec(rendered);
  if (mangled) {
    throw new Error(
      `SKILL template has a Prettier-mangled placeholder: ${mangled[0]}. ` +
        `Restore it to {{NAME}} and keep SKILL.template.md in .prettierignore.`
    );
  }

  // A renamed placeholder would otherwise ship literally into the document,
  // where it reads as documentation rather than as a bug.
  const leftover = /\{\{([A-Z_]+)\}\}/.exec(rendered);
  if (leftover) {
    throw new Error(
      `SKILL template has an unfilled placeholder: ${leftover[0]}. ` +
        `Known placeholders: ${Object.keys(substitutions).join(', ')}.`
    );
  }

  return rendered;
}
