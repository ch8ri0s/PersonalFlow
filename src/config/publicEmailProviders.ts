// SPDX-License-Identifier: EUPL-1.2
/**
 * Public Email Provider Blocklist
 * Story 5.3: Extract Companies from Gmail Data
 *
 * Contains domains of public email providers that should NOT be used
 * for company extraction (e.g., gmail.com does not imply a "Gmail" company).
 */

export const PUBLIC_EMAIL_PROVIDERS = new Set([
  // Google
  'gmail.com',
  'googlemail.com',

  // Yahoo
  'yahoo.com',
  'yahoo.co.uk',
  'yahoo.fr',
  'yahoo.de',
  'yahoo.co.jp',
  'yahoo.co.in',
  'ymail.com',
  'rocketmail.com',

  // Microsoft
  'hotmail.com',
  'hotmail.co.uk',
  'hotmail.fr',
  'hotmail.de',
  'outlook.com',
  'outlook.fr',
  'outlook.de',
  'live.com',
  'live.co.uk',
  'live.fr',
  'msn.com',

  // Apple
  'icloud.com',
  'me.com',
  'mac.com',

  // AOL
  'aol.com',
  'aim.com',

  // Proton
  'protonmail.com',
  'protonmail.ch',
  'proton.me',
  'pm.me',

  // Zoho
  'zoho.com',
  'zohomail.com',

  // GMX
  'gmx.com',
  'gmx.net',
  'gmx.de',
  'gmx.fr',

  // Russian providers
  'mail.ru',
  'yandex.ru',
  'yandex.com',
  'rambler.ru',

  // Chinese providers
  'qq.com',
  '163.com',
  '126.com',
  'sina.com',
  'aliyun.com',

  // French providers
  'laposte.net',
  'orange.fr',
  'free.fr',
  'sfr.fr',
  'wanadoo.fr',

  // German providers
  'web.de',
  't-online.de',
  'freenet.de',

  // Other international
  'rediffmail.com',
  'tutanota.com',
  'tuta.io',
  'fastmail.com',
  'fastmail.fm',
  'hushmail.com',
  'inbox.com',
  'mail.com',

  // Disposable/temporary providers
  'mailinator.com',
  'guerrillamail.com',
  'tempmail.com',
  'throwaway.email',
  'sharklasers.com',
  'guerrillamailblock.com',
  'yopmail.com',
  'yopmail.fr',
]);

/**
 * Check if a domain belongs to a public email provider.
 * Returns true if the domain should NOT be used for company extraction.
 */
export function isPublicEmailProvider(domain: string): boolean {
  if (!domain) return false;
  return PUBLIC_EMAIL_PROVIDERS.has(domain.toLowerCase());
}
