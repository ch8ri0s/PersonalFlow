// SPDX-License-Identifier: EUPL-1.2
/**
 * McpAdapter — adds MCP-specific services on top of shared bootstrap.
 *
 * Currently only adds NoteFileService; future MCP-only services go here.
 *
 * Epic A1 — Story A1.3
 */

import { NoteFileService } from '../../../services/kg/NoteFileService';
import type { SharedServices, McpServices } from '../types';

export class McpAdapter {
  async bootstrap(
    shared: SharedServices,
    notesDir: string
  ): Promise<McpServices> {
    const noteFileService = new NoteFileService(notesDir);
    return { ...shared, noteFileService };
  }
}
