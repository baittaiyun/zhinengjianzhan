/** 需求确认后画原型：读项目里改过的 DESIGN.md，不在画页时访问线上。 */

import fs from 'node:fs'
import path from 'node:path'
import { agentsRoot } from '../agent/readSkill'

/** 需求里的四档视觉方向，对应本地的一份。参考站没点名、或本地没有那一份时用这个。 */
const BY_STYLE: Record<string, string> = {
  'clean-blue': 'coinbase',
  'tech-dark': 'linear.app',
  'biz-gray': 'notion',
  vivid: 'wise'
}

const blockCache = new Map<string, string>()

function designRoot(): string {
  return path.join(agentsRoot(), 'global', 'design')
}

function localSlugs(): string[] {
  const root = designRoot()
  if (!fs.existsSync(root)) return []
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(root, entry.name, 'DESIGN.md')))
    .map((entry) => entry.name)
}

export function designSlugFor(reference: string, styleId: string, list: string[]): string {
  const named = matchReference(reference, list)
  if (named) return named
  const fallback = BY_STYLE[styleId] || 'notion'
  if (!list.length || list.includes(fallback)) return fallback
  return list.includes('notion') ? 'notion' : list[0] || fallback
}

export async function designMdBlockFor(panel: { styleId?: string; reference?: string }): Promise<string> {
  const styleId = panel.styleId || ''
  const reference = panel.reference || ''
  const key = `${styleId}\n${reference}`
  const hit = blockCache.get(key)
  if (hit !== undefined) return hit
  const list = localSlugs()
  const slug = designSlugFor(reference, styleId, list)
  const text = readLocal(slug)
  const block = text ? wrap(slug, text) : ''
  if (block) console.log('[proto] 视觉参考 本地 DESIGN.md', slug)
  else console.warn('[proto] 本地没有这份 DESIGN.md，按需求接着画', slug)
  blockCache.set(key, block)
  return block
}

function readLocal(slug: string): string {
  const file = path.join(designRoot(), slug, 'DESIGN.md')
  if (!fs.existsSync(file)) return ''
  return fs.readFileSync(file, 'utf8').trim()
}

function wrap(slug: string, text: string): string {
  return [
    `视觉按下面这份已经改过的 DESIGN.md 画（本地 ${slug}）。开头「已按建站场景改过」和后文不一致时，以开头为准。`,
    '品牌名、栏目、文案、电话地址以需求为准。需求里写了色号时，主按钮和重点色用需求色号，中性色、深色底、间距、圆角、组件外形仍按这份文件。',
    '不要把参考站的品牌名写进客户站。',
    text
  ].join('\n')
}

function matchReference(reference: string, list: string[]): string {
  const fromUrl = reference.match(/getdesign\.md\/(?:design-md\/)?([a-z0-9.-]+)/i)?.[1]?.toLowerCase()
  if (fromUrl && list.includes(fromUrl)) return fromUrl
  if (!list.length || !reference.trim()) return ''
  const hits = list.filter((slug) => mentions(reference, slug))
  hits.sort((a, b) => b.length - a.length)
  return hits[0] || ''
}

function mentions(reference: string, slug: string): boolean {
  const normalized = reference.toLowerCase().replace(/[.\-_]+/g, ' ')
  return needles(slug).some((needle) => {
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(normalized)
  })
}

function needles(slug: string): string[] {
  const raw = slug.toLowerCase()
  const noTld = raw.replace(/\.(app|ai)$/i, '')
  const found = new Set<string>([noTld.replace(/-/g, ' '), noTld.replace(/-/g, '')])
  return [...found].filter((item) => item.replace(/[^a-z0-9]/g, '').length >= 3)
}
