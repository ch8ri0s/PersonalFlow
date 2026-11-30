// SPDX-License-Identifier: EUPL-1.2
/**
 * triage-inbox prompt — Guide an agent that can also read the user's mailbox
 * (through a Gmail / email MCP connector) to keep PersonalFLOW current:
 * log exchanges with known contacts, propose new people for review, skip
 * bulk senders. The agent-mediated counterpart of the in-app Gmail scan.
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerTriageInbox(server: McpServer): void {
  server.registerPrompt(
    'triage-inbox',
    {
      title: 'Triage Inbox',
      description:
        'Reconcile recent email with the CRM — log exchanges with known contacts, propose new correspondents for review, skip newsletters and bots. Needs an email tool alongside PersonalFLOW.',
      argsSchema: {
        period: z
          .string()
          .optional()
          .describe(
            "Window to look at, e.g. 'today', 'this week' (default: the last 7 days)"
          ),
        focus: z
          .string()
          .optional()
          .describe(
            'Optional narrowing — a label, a project, a company, a person'
          ),
      },
    },
    async ({ period, focus }) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Reconcile my email from ${period || 'the last 7 days'} with my PersonalFLOW CRM.${focus ? `\n\nFocus on: ${focus}` : ''}

Use your email tool to list the messages in that window. Work from headers only — sender, recipients, date, subject, message id. Do not open bodies unless a name or company is genuinely ambiguous.

For each distinct correspondent (skip me):
1. Look them up with find-contacts, searching by email address first, then by name.
2. If they are a known contact: call record-interaction once per message with interaction_type "email", source "gmail", the message's date as occurred_at, and the message id as source_ref. Repeats are harmless — the tool is idempotent.
3. If they are unknown and clearly a real person I exchange mail with: call propose-contact with their email, display name, and the counts of messages received from and sent to them in the window, and origin "host_connector" (the details come from your mail connector). Only pass company_name when it is stated, never guessed. Do NOT call add-contact — proposals are reviewed and approved by me in the app.
4. If they are a newsletter, notification, noreply or support alias: skip them and say nothing about them.

If propose-contact answers result "refused" with reason "pending_cap", stop proposing: too many proposals are waiting, so ask me to review the Suggestions Inbox first.

If a write tool is refused because PersonalFLOW is open or the write category is disabled, keep going with the read-only steps, then tell me which writes are pending and why.

Finish with a short summary in three groups: known contacts I exchanged mail with (name, count, latest date), new people proposed for review, and anything you were unsure about — for those, ask me rather than deciding.`,
          },
        },
      ],
    })
  );
}
