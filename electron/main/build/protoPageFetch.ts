import { readDeepSeekKey } from '../model/ModelConfigService'

const FETCH_URL = 'https://api.deepseek.com/v1/tools/fetch'

function pageUrl(raw: string): string {
  const text = raw.trim()
  const found = text.match(/https?:\/\/[^\s<>"']+/i)
  const url = (found?.[0] || text).replace(/[),。，]+$/, '')
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
    if (!parsed.hostname || parsed.username || parsed.password) return ''
    return parsed.toString()
  } catch {
    return ''
  }
}

/** 用 DeepSeek 的抓取接口打开一个公开网页。返回标题和正文，正文是 Markdown，不是网页源码。 */
export async function fetchPublicPage(raw: string): Promise<string> {
  const url = pageUrl(raw)
  if (!url) return '这不是一个可以打开的网页地址。'
  const key = readDeepSeekKey()
  if (!key) return '本机模型配置里没有 DeepSeek 的密钥，打不开这个网页。'
  let res: Response
  try {
    res = await fetch(FETCH_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(60_000)
    })
  } catch (error) {
    return error instanceof Error ? error.message : '网页没有打开'
  }
  const body = (await res.json().catch(() => null)) as { title?: string; content?: string; error?: { message?: string } } | null
  if (!res.ok) return body?.error?.message || `抓取返回 ${res.status}`
  const title = String(body?.title || '').trim()
  const content = String(body?.content || '').trim()
  if (!content) return `打开了 ${url}，没有拿到正文。`
  const text = content.length > 12000 ? `${content.slice(0, 12000)}\n\n（后面还有 ${content.length - 12000} 字，这一次没有附上）` : content
  return [`标题：${title || '（没有标题）'}`, `地址：${url}`, '下面是这一页整理后的正文，不是 HTML 源码。', '', text].join('\n')
}
