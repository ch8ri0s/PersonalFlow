// SPDX-License-Identifier: EUPL-1.2
/**
 * DOM ids the shell and its pages share (Stories 86.3, 87.5). Kept in one
 * module so `layout/` and `components/` agree without importing each other.
 */

/** `<main id="shell-main">` — the shell content column (ShellContent). */
export const SHELL_MAIN_ID = 'shell-main';

/** The contact-detail LinkedIn column (`aria-controls` of "Enrich"). */
export const LINKEDIN_COLUMN_ID = 'linkedin-column';

/** The LinkedIn column's heading (`tabindex="-1"`, a focus fallback). */
export const LINKEDIN_COLUMN_TITLE_ID = 'linkedin-column-title';
