// SPDX-License-Identifier: EUPL-1.2
/**
 * Side-effect module: marks the real process as headless. `src/cli/index.ts`
 * imports this FIRST, before any module that reads `PERSONALFLOW_MCP` (the
 * logger reads it at import time). Kept apart from `headlessProcess.ts` so a
 * test can import the function without changing the test runner's env.
 */
import { markHeadlessProcess } from './headlessProcess';

markHeadlessProcess(process.env);
