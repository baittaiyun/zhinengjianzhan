import { readAgentSkill } from './readSkill'

/** 需求阶段 AI 经理的上班规范。对话系统提示词只读这一份。 */
export const NEED_MANAGER_SKILL = 'global/skills/need-manager.md'

export function buildNeedManagerPrompt(): string {
  return readAgentSkill(NEED_MANAGER_SKILL)
}
