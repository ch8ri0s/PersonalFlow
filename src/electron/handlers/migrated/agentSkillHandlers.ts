// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent skill IPC handler (Story 92.2).
 *
 * `kg:settings:getAgentSkill` serves the rendered `use-personalflow/SKILL.md`
 * to the read-only skill view in Settings → AI Agent Access. The text is the
 * compiled `SKILL_MD` module, the same bytes the skill folder and the Skill
 * Pack ZIP carry, so the renderer never imports `src/mcp`. It holds no
 * contact data and reads no service.
 */
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import { schemas } from '../../validation/schemas';
import { SKILL_MD } from '../../../mcp/skill/skillContent';
import { SKILL_DIR_NAME } from '../../../mcp/skill/skillPack';

/** `kg:settings:getAgentSkill` data, snake_case like every settings payload. */
export interface AgentSkillData {
  skill_md: string;
  skill_name: string;
}

export function registerAgentSkillHandlers(factory: IPCHandlerFactory): void {
  factory.register({
    channel: 'kg:settings:getAgentSkill',
    schema: schemas.settings.getAll, // no parameters
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: () =>
      Promise.resolve({
        success: true,
        data: { skill_md: SKILL_MD, skill_name: SKILL_DIR_NAME },
      }),
  });
}
