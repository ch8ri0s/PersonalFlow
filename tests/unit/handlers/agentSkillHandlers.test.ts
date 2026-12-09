// SPDX-License-Identifier: EUPL-1.2
/**
 * `kg:settings:getAgentSkill` (Story 92.2): serves the committed SKILL.md and
 * the skill folder name, snake_case, with no service.
 */
import { describe, it, expect } from 'vitest';
import { registerAgentSkillHandlers } from '../../../src/electron/handlers/migrated/agentSkillHandlers';
import { SKILL_MD } from '../../../src/mcp/skill/skillContent';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

function registered() {
  const { factory, registeredHandlers } = makeMockFactory();
  registerAgentSkillHandlers(factory);
  return registeredHandlers;
}

describe('registerAgentSkillHandlers', () => {
  it('registers only kg:settings:getAgentSkill', () => {
    const { factory } = makeMockFactory();
    registerAgentSkillHandlers(factory);

    expectRegisteredChannels(factory, ['kg:settings:getAgentSkill']);
  });

  it('returns the rendered SKILL.md and the skill name', async () => {
    const config = registered().get('kg:settings:getAgentSkill');

    const result = await config!.handler({}, {} as never, {} as never);

    expect(result).toEqual({
      success: true,
      data: { skill_md: SKILL_MD, skill_name: 'use-personalflow' },
    });
  });

  it('accepts a call with no parameters', () => {
    const schema = registered().get('kg:settings:getAgentSkill')!.schema!;

    expect(schema.safeParse(undefined).success).toBe(true);
  });
});
