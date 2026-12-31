// SPDX-License-Identifier: EUPL-1.2
/**
 * The MCP prompts, as plain data: the one definition the headless plugins
 * register, the stdio proxy serves (`prompts/list`, `prompts/get`) and the
 * skill documents, so the three cannot drift apart.
 *
 * A prompt only renders text: it reads no data, so it needs neither the app
 * nor the ledger, and the proxy serves it whether or not PersonalFLOW runs.
 * Imports nothing: the proxy bundle carries no SDK 1.x and no zod
 * (`scripts/check-mcp-proxy-bundle.cjs`).
 *
 * The text names only tools the app serves to assistants
 * (`catalog/served.ts`) or the proxy's own `start-personalflow`; a test keeps
 * it that way. Names no hidden source (AD-31, Story 89.4).
 */

/** One argument of a prompt; every value is a string. */
export interface PromptArgument {
  name: string;
  description: string;
  required: boolean;
}

/** One MCP prompt. */
export interface PromptDefinition {
  name: string;
  title: string;
  description: string;
  /** The plugin that registers it on the headless server. */
  plugin: 'contacts' | 'maintenance';
  arguments: readonly PromptArgument[];
  /** The user message, from arguments already checked by {@link checkPromptArguments}. */
  render(args: Readonly<Record<string, string | undefined>>): string;
}

export const TRIAGE_INBOX: PromptDefinition = {
  name: 'triage-inbox',
  title: 'Triage Inbox',
  description:
    'Reconcile recent email with the CRM — see which correspondents are already contacts, propose new ones for review, skip newsletters and bots. Needs an email tool alongside PersonalFLOW.',
  plugin: 'contacts',
  arguments: [
    {
      name: 'period',
      description:
        "Window to look at, e.g. 'today', 'this week' (default: the last 7 days)",
      required: false,
    },
    {
      name: 'focus',
      description:
        'Optional narrowing — a label, a project, a company, a person',
      required: false,
    },
  ],
  render: ({ period, focus }) =>
    `Reconcile my email from ${period || 'the last 7 days'} with my PersonalFLOW CRM.${focus ? `\n\nFocus on: ${focus}` : ''}

Use your email tool to list the messages in that window. Work from headers only — sender, recipients, date, subject, message id. Do not open bodies unless a name or company is genuinely ambiguous.

For each distinct correspondent (skip me):
1. Look them up with find-contacts, searching by email address first, then by name.
2. If they are a known contact: write nothing. Note them for the summary.
3. If they are unknown and clearly a real person I exchange mail with: call propose-contact with their email, display name, and the counts of messages received from and sent to them in the window, and origin "host_connector" (the details come from your mail connector). Only pass company_name when it is stated, never guessed. Do NOT call add-contact — proposals are reviewed and approved by me in the app. For many people at once, use propose-batch.
4. If they are a newsletter, notification, noreply or support alias: skip them and say nothing about them.

If propose-contact answers result "refused" with reason "pending_cap", stop proposing: too many proposals are waiting, so ask me to review the Suggestions Inbox first.

If a call is refused with TOOL_OFF, NOT_AVAILABLE_TO_HOSTS or MCP_DISABLED, stop making that kind of call, finish what you can with the others, and tell me what was refused.

Finish with a short summary in three groups: known contacts I exchanged mail with (name, count, latest date), new people proposed for review, and anything you were unsure about — for those, ask me rather than deciding.`,
};

export const WHO_IS_THIS: PromptDefinition = {
  name: 'who-is-this',
  title: 'Who Is This?',
  description:
    'Pull up everything you know about a person — full profile, relationships, notes, and how you are connected.',
  plugin: 'contacts',
  arguments: [
    {
      name: 'person_name',
      description: "Person's name or partial info (email, company)",
      required: true,
    },
  ],
  render: ({ person_name }) =>
    `I need to remember who ${person_name} is.

Look them up in my PersonalFLOW CRM and give me the full picture:
1. Search for them using find-contacts — try name, email, and company variations
2. If found, get their full profile using get-contact — include all notes
3. Show their network using get-network — who they know and how
4. Find who connects us using find-path — the person to ask first and the intro paths
5. Summarize: who they are, how I know them, key notes, and who connects us
6. If multiple matches, show me all candidates and ask which one
7. If not found, tell me and offer to propose them with add-contact`,
};

export const JUST_MET_SOMEONE: PromptDefinition = {
  name: 'just-met-someone',
  title: 'Just Met Someone',
  description:
    'Record a new contact you just met — proposes the contact with how-we-met context and company for your approval, or, for an existing contact, drafts the context for you to add in the app and proposes links to people you both know.',
  plugin: 'contacts',
  arguments: [
    { name: 'person_name', description: "Person's name", required: true },
    {
      name: 'context',
      description: 'Where/how you met them',
      required: true,
    },
    {
      name: 'details',
      description:
        'Anything else you remember — company, role, topics, shared connections',
      required: false,
    },
  ],
  render: ({ person_name, context, details }) =>
    `I just met ${person_name} — ${context}.${details ? `\n\nHere's what I remember: ${details}` : ''}

Help me record this in my PersonalFLOW CRM:
1. Check if they already exist using find-contacts (search by name)
2. If not found, propose them with add-contact — include how_we_met, a note with anything noteworthy, their company and any details I mentioned. Nothing is created until I approve the proposal in PersonalFLOW's Suggestions Inbox
3. If they already exist, do not change them: you cannot edit an existing contact. Give me the note to add (how we met and anything noteworthy), and I will add it in PersonalFLOW. If I mentioned people we both know who are contacts, propose each link with link-contacts and tell me each one is waiting for my approval in PersonalFLOW's Suggestions Inbox, not that it was added
4. Show me the existing profile using get-contact, or tell me the proposal is waiting for my approval`,
};

export const WEEKLY_REVIEW: PromptDefinition = {
  name: 'weekly-review',
  title: 'Weekly Review',
  description:
    'Review your PersonalFLOW contacts and surface what needs attention — duplicates, orphans, and profile gaps from gap-analysis.',
  plugin: 'maintenance',
  arguments: [],
  render: () => `Run a weekly review of my PersonalFLOW CRM:

1. Get the overall summary using crm-summary
2. Report: total contacts, new this week, top tags
3. Find likely duplicates using find-duplicates — list the top pairs (I merge them in the app)
4. Call gap-analysis with no contact for gap counts and the prioritized list of contacts with gaps. Report the open count per gap type and the top contacts with their gaps; treat only what gap-analysis returns as missing data. To list the contacts with one kind of gap, pass gap_type rather than paging through the whole list
5. For contacts added this week, suggest recording how I met them
6. Give me a prioritized action list: what should I clean up or follow up on?`,
};

/** Every prompt, in the order hosts list them. */
export const PROMPT_DEFINITIONS: readonly PromptDefinition[] = [
  JUST_MET_SOMEONE,
  WHO_IS_THIS,
  TRIAGE_INBOX,
  WEEKLY_REVIEW,
];

/** The prompt called `name`, or null. */
export function findPromptDefinition(name: string): PromptDefinition | null {
  return PROMPT_DEFINITIONS.find((prompt) => prompt.name === name) ?? null;
}

/**
 * The arguments of a `prompts/get` call, checked against `prompt`: an error
 * message for a missing required argument or a value that is not a string,
 * else the string arguments (unknown names dropped).
 */
export function checkPromptArguments(
  prompt: PromptDefinition,
  raw: unknown
):
  | { ok: true; args: Record<string, string | undefined> }
  | { ok: false; message: string } {
  const given =
    typeof raw === 'object' && raw !== null && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const args: Record<string, string | undefined> = {};
  for (const argument of prompt.arguments) {
    const value = given[argument.name];
    if (value === undefined || value === null || value === '') {
      if (argument.required) {
        return {
          ok: false,
          message: `Prompt ${prompt.name} needs the argument ${argument.name}`,
        };
      }
      continue;
    }
    if (typeof value !== 'string') {
      return {
        ok: false,
        message: `Argument ${argument.name} of prompt ${prompt.name} must be a string`,
      };
    }
    args[argument.name] = value;
  }
  return { ok: true, args };
}

/** A `prompts/get` result: the description and one user text message. */
// A type alias, not an interface: the SDK's result type has an index
// signature, which only an alias satisfies implicitly.
export type PromptResult = {
  description: string;
  messages: { role: 'user'; content: { type: 'text'; text: string } }[];
};

/** The `prompts/get` result of `prompt` for checked `args`. */
export function promptMessages(
  prompt: PromptDefinition,
  args: Readonly<Record<string, string | undefined>>
): PromptResult {
  return {
    description: prompt.description,
    messages: [
      {
        role: 'user',
        content: { type: 'text', text: prompt.render(args) },
      },
    ],
  };
}
