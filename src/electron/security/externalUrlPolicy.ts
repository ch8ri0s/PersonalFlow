// SPDX-License-Identifier: EUPL-1.2
/**
 * externalUrlPolicy - which web links the app may hand to the user's browser.
 *
 * DW-1282, owner decision 2026-12-30. Links come from user data (company
 * websites, meeting links), so the policy cannot be a host allowlist. It is:
 *
 *   - only `http:` and `https:` open; every other scheme stays blocked;
 *   - a link that embeds a username or password is refused
 *     (`https://www.linkedin.com@evil.com/` really goes to evil.com);
 *   - a link whose host is an IP address is refused, in any spelling.
 *
 * One function serves both ways a link leaves the app: the main window's
 * `setWindowOpenHandler` (`window.open`, `target="_blank"`) and the
 * `system:openExternal` schema, which additionally keeps its own stricter
 * product-host allowlist.
 *
 * The check runs on the WHATWG-parsed URL, never on the raw string: the parser
 * lowercases the scheme and host, and rewrites every IPv4 spelling (decimal
 * `2130706433`, hex `0x7f000001`, octal `0177.0.0.1`, short `127.1`, trailing
 * dot `127.0.0.1.`) to dotted decimal and every IPv6 host to bracket form.
 * So the two host patterns below are exact, with no `node:net` dependency.
 */

export type ExternalWebUrlRefusal =
  | 'invalid_url'
  | 'scheme_not_allowed'
  | 'credentials_in_url'
  | 'ip_address_host';

export type ExternalWebUrlVerdict =
  | { allowed: true; url: URL }
  | { allowed: false; reason: ExternalWebUrlRefusal };

const WEB_SCHEMES = new Set(['http:', 'https:']);

/** A WHATWG-serialised IPv4 host is always four dotted decimal parts. */
const IPV4_HOST = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function isIpAddressHost(hostname: string): boolean {
  return hostname.startsWith('[') || IPV4_HOST.test(hostname);
}

/** Applies the DW-1282 policy to `raw` and says why it was refused. */
export function evaluateExternalWebUrl(raw: string): ExternalWebUrlVerdict {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { allowed: false, reason: 'invalid_url' };
  }
  if (!WEB_SCHEMES.has(url.protocol)) {
    return { allowed: false, reason: 'scheme_not_allowed' };
  }
  if (url.username !== '' || url.password !== '') {
    return { allowed: false, reason: 'credentials_in_url' };
  }
  if (isIpAddressHost(url.hostname)) {
    return { allowed: false, reason: 'ip_address_host' };
  }
  return { allowed: true, url };
}
