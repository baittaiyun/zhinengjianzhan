import { readAgentSkill } from '../agent/readSkill'
import { hasSiteFooter, hasSiteHeader } from '../agent/protoHtmlValid'
import { chatBody } from '../model/chatRequest'
import type { NeedPanelState } from '../agent/buildSession'
import type { SiteChrome } from '../../../src/utils/protoSiteChrome'

const FETCH_MS = 600_000
const CHROME_COMPLETION_TOKENS = 16_384

export { applySiteChrome, composePage, graftSiteHeader, siteHeaderHtml, type SiteChrome } from '../../../src/utils/protoSiteChrome'

export async function fetchSiteChrome(
  cred: { url: string; model: string; apiKey: string },
  panel: NeedPanelState
): Promise<SiteChrome | null> {
  const system = [
    readAgentSkill('global/skills/content-policy.md'),
    readAgentSkill('global/skills/proto.md'),
    '只输出一个 JSON，不要 markdown。字段：css（仅导航和页脚用到的 CSS）、header（含 <header> 或 <nav> 的顶栏 HTML）、footer（含 <footer> 的页脚 HTML）。导航项用 panel.columns，链到相对 html 文件名。颜色用 panel.colors。'
  ].join('\n\n')
  const res = await fetch(cred.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cred.apiKey}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(FETCH_MS),
    body: JSON.stringify(
      chatBody(cred.url, cred.model, [
        { role: 'system', content: system },
        { role: 'user', content: `为这个站写全站共用的顶栏和页脚。panel：${JSON.stringify(panel)}` }
      ], { think: false, maxCompletionTokens: CHROME_COMPLETION_TOKENS })
    )
  })
  const body = (await res.json().catch(() => ({}))) as {
    error?: { message?: string }
    choices?: { message?: { content?: string } }[]
  }
  if (!res.ok) throw new Error(body.error?.message || `公共头尾接口返回 ${res.status}`)
  const text = (body.choices?.[0]?.message?.content || '').replace(/```json|```/g, '').trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const data = JSON.parse(text.slice(start, end + 1)) as { css?: string; header?: string; footer?: string }
    const header = String(data.header || '')
    const footer = String(data.footer || '')
    if (!hasSiteHeader(header) || !hasSiteFooter(footer)) return null
    return { css: String(data.css || ''), header, footer }
  } catch {
    return null
  }
}
