// SPDX-License-Identifier: EUPL-1.2
/**
 * `--install-skill` / `--print-skill` handling for the MCP server entry point.
 *
 * Both short-circuit `main()` before `headlessInit` and before the
 * `mcp_enabled` master gate. That ordering is deliberate: the skill document is
 * static text describing the tool surface — it holds no contact data — and the
 * moment a user most needs to install it is *before* they have enabled the
 * server. Requiring the database, or consent, to write a documentation file
 * would invert that.
 *
 * Because the transport is never connected on these paths, stdout is free to
 * write to without corrupting the JSON-RPC stream.
 */

import { installSkill } from './installSkill';
import { SKILL_MD } from './skillContent';

export type SkillCommand =
  | { kind: 'print' }
  | { kind: 'install'; targetDir: string };

export interface SkillCommandDeps {
  stdout?: (text: string) => void;
  install?: (targetDir: string, content: string) => string;
}

/**
 * Parse skill flags out of argv, or null when this is an ordinary server start.
 */
export function parseSkillCommand(argv: string[]): SkillCommand | null {
  if (argv.includes('--print-skill')) {
    return { kind: 'print' };
  }

  const idx = argv.indexOf('--install-skill');
  if (idx === -1) {
    return null;
  }

  // A following token that is itself a flag is a missing value, not a path —
  // otherwise `--install-skill --db-path` would create a directory called
  // `--db-path`. The empty string is rejected downstream by `installSkill`,
  // which owns the one validation message.
  const next = argv[idx + 1];
  const targetDir = next && !next.startsWith('--') ? next : '';

  return { kind: 'install', targetDir };
}

/** Execute a parsed skill command. */
export function runSkillCommand(
  command: SkillCommand,
  deps: SkillCommandDeps = {}
): void {
  const write = deps.stdout ?? ((text: string) => process.stdout.write(text));
  const install = deps.install ?? installSkill;

  if (command.kind === 'print') {
    write(SKILL_MD);
    return;
  }

  const written = install(command.targetDir, SKILL_MD);
  write(`Installed PersonalFLOW agent skill to ${written}\n`);
}
