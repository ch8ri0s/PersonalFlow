// SPDX-License-Identifier: EUPL-1.2
/**
 * Handler types shared by the tool files and `toolHandlers.ts`.
 *
 * A handler is a plain function of `(services, args)`: no `McpServer`, no
 * consent gate. Registration, validation and consent live in
 * `registerCatalog.ts`, so a handler unit-tests by calling it directly.
 */

import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { AgentSurfaceServices } from './types';

export type ToolResult = CallToolResult;

export type ToolHandler<Args = any> = (
  services: AgentSurfaceServices,
  args: Args
) => Promise<ToolResult>;
