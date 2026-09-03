// SPDX-License-Identifier: EUPL-1.2
/**
 * Side-effect module: applies the stdio guard to the real process globals.
 *
 * Kept separate from `stdioGuard.ts` so that importing the function under test
 * does not mutate the test runner's own console. `src/mcp/server.ts` imports
 * this FIRST — see the ordering note in `stdioGuard.ts`.
 */
import { installStdioGuard } from './stdioGuard';

installStdioGuard({ env: process.env, console });
