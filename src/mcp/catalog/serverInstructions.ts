// SPDX-License-Identifier: EUPL-1.2
/**
 * The MCP `instructions` the stdio proxy sends in its `initialize` answer:
 * the guidance that changes between PersonalFLOW versions, rendered from the
 * catalog so it is as current as the app the assistant talks to.
 *
 * A skill the user installed was written for one version and stays as it was
 * until they replace it. These instructions, the tool list and the tool
 * descriptions come from the installed app, so they win where a skill
 * disagrees. Hosts differ in what they read: Codex and Claude Code pass
 * `instructions` to the model (Codex advises a self-contained first 512
 * characters, Claude Code cuts at 4,096), and Claude Desktop chat may not
 * read them at all. Anything an assistant must know therefore also lives in
 * a tool description; this text is the cross-tool summary.
 *
 * The first paragraph stands alone. Built at snapshot time
 * (`ledgerCatalog`), so the proxy carries plain text and no catalog code.
 * Names no hidden source (AD-31).
 */
import { catalogForProfile } from './index';
import { isLedgerServed } from './served';
import type { AgentProfile } from './types';

/** The tool names of `profile` the ledger serves in `toolClass`. */
function servedNames(
  profile: AgentProfile,
  toolClass: 'read' | 'write' | 'propose-only'
): string[] {
  return catalogForProfile(profile)
    .filter((entry) => entry.class === toolClass && isLedgerServed(entry))
    .map((entry) => entry.name);
}

/** The catalog's write tools no assistant is given, by title. */
function unservedWriteTitles(profile: AgentProfile): string[] {
  return catalogForProfile(profile)
    .filter((entry) => entry.class === 'write' && !isLedgerServed(entry))
    .map((entry) => entry.title);
}

/** `a, b or c`. */
function orList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;
}

/** The `instructions` for `profile`. */
export function renderServerInstructions(profile: AgentProfile): string {
  const unserved = unservedWriteTitles(profile);
  const elsewhere =
    unserved.length > 0
      ? `Assistants are not given ${orList(unserved)}, and never merge or delete.`
      : 'Assistants never merge or delete.';
  const groups: [label: string, names: string[]][] = [
    ['Read tools', servedNames(profile, 'read')],
    ['Proposing contacts and links', servedNames(profile, 'write')],
    ['Queueing suggestions', servedNames(profile, 'propose-only')],
  ];
  const toolLines = groups
    .filter(([, names]) => names.length > 0)
    .map(([label, names]) => `${label}: ${names.join(', ')}.`);
  const paragraphs = [
    "PersonalFLOW is the user's private CRM, on their own computer. This " +
      "server's tool list, its tool descriptions and these instructions " +
      'come from the PersonalFLOW app installed now, so they are current. A ' +
      'PersonalFLOW skill may be older: where it disagrees with them, follow ' +
      'the server.',
    'Writes only propose: nothing is saved until the user approves it in ' +
      'PersonalFLOW. Say a contact or a link is waiting for their approval, ' +
      'never that it was added.',
    toolLines.join('\n'),
    `${elsewhere} When a change needs a tool this server does not list, say ` +
      'what should change; the user makes it in the PersonalFLOW app. No ' +
      'setting turns on a tool the server does not list.',
    'When PersonalFLOW is closed, start-personalflow opens it. When a call ' +
      'fails, relay its message in your own words and do not retry in a loop.',
  ];
  return paragraphs.filter((paragraph) => paragraph !== '').join('\n\n');
}
