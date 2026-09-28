import { readAgentSkill } from './readSkill'

const SEO_SKILL = 'global/skills/seo-optimization.md'
const GEO_SKILL = 'global/skills/geo-optimization.md'

export type OptimizationFlags = {
  seo?: Record<string, boolean>
  geo?: Record<string, boolean>
}

/** 按侧栏勾选组装注入 system prompt 的优化技能片段 */
export function buildOptimizationSkillPrompt(flags: OptimizationFlags): string {
  const parts: string[] = []

  const seoOn = flags.seo && Object.values(flags.seo).some(Boolean)
  const geoOn = flags.geo && Object.values(flags.geo).some(Boolean)

  if (seoOn) {
    const body = readAgentSkill(SEO_SKILL)
    if (body) {
      const enabled = Object.entries(flags.seo!)
        .filter(([, v]) => v)
        .map(([k]) => k)
        .join('、')
      parts.push(`## SEO 优化（用户已勾选：${enabled || '部分'}）\n\n${body}`)
    }
  }

  if (geoOn) {
    const body = readAgentSkill(GEO_SKILL)
    if (body) {
      const enabled = Object.entries(flags.geo!)
        .filter(([, v]) => v)
        .map(([k]) => k)
        .join('、')
      parts.push(`## GEO 优化（用户已勾选：${enabled || '部分'}）\n\n${body}`)
    }
  }

  return parts.join('\n\n---\n\n')
}
