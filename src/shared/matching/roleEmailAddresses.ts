// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-359: the one list of non-personal email local parts — automated
 * senders and role/list mailboxes (info@, team@, noreply@, …).
 *
 * Two readers, two matching rules:
 *  - `ContactClassifier` classifies a sender by its exact lower-cased local
 *    part (`AUTOMATED_LOCAL_PARTS` → automated_service, `ROLE_LOCAL_PARTS`
 *    → mailing_list), with no `+tag` stripping;
 *  - dedup scoring ({@link isRoleEmailAddress}) ignores an address whose
 *    local part, lower-cased and with any `+tag` removed, is in either
 *    list: a shared role mailbox is not evidence that two contacts are the
 *    same person.
 *
 * `emailParser.ts` (Gmail plugin) keeps its own strict subset
 * (`MACHINE_SENDER_PREFIXES`) for early pre-filtering.
 *
 * Leaf module: no imports (see this directory's README).
 *
 * @module shared/matching/roleEmailAddresses
 */

/** Automated-sender local parts (system-generated, never a person). */
export const AUTOMATED_LOCAL_PARTS = Object.freeze([
  'noreply',
  'no-reply',
  'no.reply',
  'do-not-reply',
  'donotreply',
  'notifications',
  'notification',
  'alerts',
  'alert',
  'system',
  'mailer-daemon',
  'postmaster',
  'bounce',
  'auto',
  'daemon',
  'robot',
  'bot',
  'auto-confirm',
  'root',
  'webmaster',
] as const);

/** Mailing-list / generic role local parts (non-personal mailboxes). */
export const ROLE_LOCAL_PARTS = Object.freeze([
  'newsletter',
  'digest',
  'updates',
  'update',
  'announce',
  'subscribe',
  'unsubscribe',
  'marketing',
  'campaign',
  'promo',
  'promotions',
  'info',
  'hello',
  'team',
  'support',
  'contact',
  'news',
  'weekly',
  'daily',
  'monthly',
  'feedback',
  'admin',
  // Commercial / transactional
  'sales',
  'billing',
  'orders',
  'deals',
  'offers',
  'invoices',
  'receipts',
  'accounting',
  'purchasing',
  // Service / onboarding
  'help',
  'service',
  'success',
  'onboarding',
  'welcome',
  'invite',
  'register',
  'signup',
  'activation',
  // Generic roles
  'events',
  'webinar',
  'community',
  'careers',
  'hr',
  'legal',
  'compliance',
  'press',
  'media',
  'abuse',
  'privacy',
] as const);

const NON_PERSONAL_LOCAL_PARTS: ReadonlySet<string> = new Set<string>([
  ...AUTOMATED_LOCAL_PARTS,
  ...ROLE_LOCAL_PARTS,
]);

/**
 * Whether `email` is a role/automated mailbox for dedup scoring: its local
 * part, trimmed, lower-cased and with any `+tag` removed, is in one of the
 * lists above. An address without `@`, or with an empty local part or
 * domain, is not.
 */
export function isRoleEmailAddress(email: string): boolean {
  const value = email.trim().toLowerCase();
  const at = value.lastIndexOf('@');
  if (at <= 0 || at === value.length - 1) return false;
  const plus = value.indexOf('+');
  const localPart = value.slice(0, plus >= 0 && plus < at ? plus : at);
  return localPart !== '' && NON_PERSONAL_LOCAL_PARTS.has(localPart);
}
