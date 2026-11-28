import type { ChatColumns, ChatPalette, NeedPanelState, NeedSettled, PanelPage } from './buildSession'

export type ModelOutcome = { summary: string; text: string; data: Record<string, unknown> | null }

export function stripMarkdownJsonFence(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()
}

export function parseJsonObject(raw: string): Record<string, unknown> | null {
  const text = stripMarkdownJsonFence(raw)
  if (!text || text === '无') return null
  const candidates = [text]
  const object = text.match(/\{[\s\S]*\}/)?.[0]
  if (object && object !== text) candidates.push(object)
  for (const candidate of candidates) {
    try {
      const value = JSON.parse(candidate) as unknown
      if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>
    } catch {
      /* try next */
    }
  }
  return null
}

export function parseData(raw: string): Record<string, unknown> | null {
  const parsed = parseJsonObject(raw)
  if (parsed) return parsed
  const panel: Record<string, string> = {}
  for (const line of raw.split(/\n+/)) {
    const matched = line.trim().match(/^(品牌名称|公司名|品牌|所属行业|行业)\s*[：:]\s*(.+)$/)
    if (!matched) continue
    const value = matched[2].trim()
    if (!value || value === '无') continue
    if (/^(品牌名称|公司名|品牌)$/.test(matched[1])) panel.brand = value
    if (/^(所属行业|行业)$/.test(matched[1])) panel.industry = value
  }
  return Object.keys(panel).length ? { panel } : null
}

export function submitFromText(raw: string): Record<string, unknown> | null {
  if (!raw.trim()) return null
  const marked = raw.match(/【提交数据】\s*([\s\S]*?)(?:\s*【(?:回答|思考结论)】|$)/)
  if (marked) {
    const data = parseData(marked[1])
    if (data) return data
  }
  return parseData(raw)
}

function looksLikeProtocolDump(text: string): boolean {
  return /DSML|tool_call|invoke\s+name=/i.test(text)
}

function stripProtocolMarkup(text: string): string {
  const cleaned = text
    .replace(/<\/?｜｜[^>]+>/g, '')
    .replace(/<\/?\|[^|>]+\|>/g, '')
    .replace(/invoke\s+name="[^"]*"\s*/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return parseJsonObject(cleaned) ? '' : cleaned
}

/** 给用户看的话里不带技能、文件路径和检查代号。命中的段落整段丢掉。 */
function stripRuleLeak(text: string): string {
  const leak =
    /write_file|application\/|nav-tabs|resources\/agents|\.env\b|ENV_FORBIDDEN|HERO_COPY|ADMIN_SHAPE|OFFICIAL_UI|data-tip|site-front|admin-build|【思考|【提交数据】|php think/
  const kept = text
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter((part) => part && !leak.test(part))
  return kept.join('\n\n').trim()
}

export function splitOutcome(raw: string): ModelOutcome {
  const matched = raw.match(
    /【思考结论】\s*([\s\S]*?)\s*【提交数据】\s*([\s\S]*?)\s*【回答】\s*([\s\S]*)$/
  )
  if (matched) {
    return {
      summary: matched[1].trim(),
      data: parseData(matched[2]),
      text: matched[3].trim()
    }
  }
  const legacy = raw.match(/```jz-data\s*([\s\S]*?)```/)
  if (!legacy) return { summary: '', text: raw.trim(), data: null }
  return {
    summary: '',
    text: raw.replace(legacy[0], '').trim(),
    data: parseData(legacy[1])
  }
}

export function outcomeFromComplete(content: string, think: string): ModelOutcome {
  const spoken = splitOutcome(content)
  const planned = think ? splitOutcome(think) : { summary: '', text: '', data: null }
  const data =
    spoken.data ||
    planned.data ||
    (looksLikeProtocolDump(content) ? parseJsonObject(content) : null) ||
    submitFromText(think) ||
    submitFromText(content)
  const text = stripRuleLeak(stripProtocolMarkup(spoken.text))
  return {
    summary: spoken.summary || planned.summary,
    text,
    data
  }
}

export function asColumns(value: unknown): ChatColumns | undefined {
  if (!value || typeof value !== 'object') return undefined
  const row = value as { title?: unknown; items?: unknown }
  if (!Array.isArray(row.items)) return undefined
  const items = row.items.map((name) => String(name || '').trim()).filter(Boolean)
  if (!items.length) return undefined
  return { title: String(row.title || '栏目确认'), items }
}

export function asPages(value: unknown): PanelPage[] | undefined {
  if (!Array.isArray(value)) return undefined
  const out: PanelPage[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const row = item as { name?: unknown; kind?: unknown; brief?: unknown; summary?: unknown; text?: unknown }
    const name = String(row.name || '').trim()
    const brief = String(row.brief || row.summary || row.text || '').trim()
    const kind = String(row.kind || '').trim()
    if (!name || !brief) continue
    out.push({ name, kind, brief })
  }
  return out.length ? out : undefined
}

/** 用户原话里直说的「不要X」「要X」：AI 没交清单时由程序兜底，问句不算 */
export function wishesFromText(text: string): { must: string[]; mustNot: string[] } {
  const must: string[] = []
  const mustNot: string[] = []
  for (const seg of text.split(/[，,。；;！!\n]+/)) {
    const s = seg.trim()
    if (!s || /[?？吗]|要不要|需不需要/.test(s)) continue
    const no = s.match(/^(?:我们|我|页面上?|网站上?)?(?:不要|不需要|别放|别要|去掉)(.{2,20})$/)
    const yes = no ? null : s.match(/^(?:我们|我|页面上?|网站上?)?(?:还要|要有|要|需要|加上|加个|加一个)(.{2,20})$/)
    const item = (no || yes)?.[1].replace(/[了吧啊呢的]+$/, '').replace(/^(?:一个|一块|一些|个)/, '').trim()
    if (!item || item.length < 2) continue
    ;(no ? mustNot : must).push(item)
  }
  return { must, mustNot }
}

export function asPanel(value: unknown): Partial<NeedPanelState> | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const nested = row.panel && typeof row.panel === 'object' ? (row.panel as Record<string, unknown>) : row
  const patch: Partial<NeedPanelState> = {}
  if (typeof nested.brand === 'string' && nested.brand.trim()) patch.brand = nested.brand.trim()
  if (typeof nested.industry === 'string' && nested.industry.trim()) patch.industry = nested.industry.trim()
  if (typeof nested.styleId === 'string' && nested.styleId.trim()) patch.styleId = nested.styleId.trim()
  if (typeof nested.slogan === 'string' && nested.slogan.trim()) patch.slogan = nested.slogan.trim()
  if (nested.audience === 'b' || nested.audience === 'c' || nested.audience === 'both') patch.audience = nested.audience
  if (typeof nested.reference === 'string' && nested.reference.trim()) patch.reference = nested.reference.trim()
  if (typeof nested.phone === 'string' && nested.phone.trim()) patch.phone = nested.phone.trim()
  if (typeof nested.address === 'string' && nested.address.trim()) patch.address = nested.address.trim()
  if (typeof nested.hours === 'string' && nested.hours.trim()) patch.hours = nested.hours.trim()
  if (typeof nested.email === 'string' && nested.email.trim()) patch.email = nested.email.trim()
  if (typeof nested.icp === 'string' && nested.icp.trim()) patch.icp = nested.icp.trim()
  if (typeof nested.notes === 'string' && nested.notes.trim()) patch.notes = nested.notes.trim()
  if (typeof nested.protoChanges === 'string' && nested.protoChanges.trim()) patch.protoChanges = nested.protoChanges.trim()
  if (typeof nested.devChanges === 'string' && nested.devChanges.trim()) patch.devChanges = nested.devChanges.trim()
  if (Array.isArray(nested.columns)) patch.columns = nested.columns as NeedPanelState['columns']
  if (Array.isArray(nested.colors)) patch.colors = nested.colors as NeedPanelState['colors']
  const strs = (value: unknown) => (Array.isArray(value) ? value.map((item) => String(item ?? '').trim()).filter(Boolean).slice(0, 40) : [])
  const must = strs(nested.must)
  const mustNot = strs(nested.mustNot)
  if (must.length) patch.must = must
  if (mustNot.length) patch.mustNot = mustNot
  const pages = asPages(nested.pages) || asPages(row.pages)
  if (pages) patch.pages = pages
  if (typeof nested.purpose === 'string' && nested.purpose.trim()) patch.purpose = nested.purpose.trim()
  const hero = String(nested.heroStyle || row.heroStyle || '').trim().toLowerCase()
  if (hero === 'hero' || hero === 'banner') patch.heroStyle = hero
  const settled = asSettled(nested.settled) || asSettled(row.settled)
  if (settled) patch.settled = settled
  return Object.keys(patch).length ? patch : null
}

/** 模型交的 settled：["columns"] 或 {columns:true}，只认清单里的几项 */
export function asSettled(value: unknown): NeedSettled | undefined {
  const keys = ['columns', 'pages', 'firstScreen', 'style', 'extrasAsked'] as const
  const out: NeedSettled = {}
  if (Array.isArray(value)) {
    for (const item of value) {
      const key = String(item || '').trim()
      if ((keys as readonly string[]).includes(key)) out[key as (typeof keys)[number]] = true
    }
  } else if (value && typeof value === 'object') {
    for (const key of keys) if ((value as Record<string, unknown>)[key] === true) out[key] = true
  }
  return Object.keys(out).length ? out : undefined
}

export function imageRequestsFromData(data: Record<string, unknown> | null): { title: string; prompt: string }[] {
  if (!data) return []
  const nested = data.panel && typeof data.panel === 'object' ? (data.panel as Record<string, unknown>).images : undefined
  const raw = Array.isArray(data.images) ? data.images : nested
  if (!Array.isArray(raw)) return []
  const out: { title: string; prompt: string }[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const row = item as { title?: unknown; name?: unknown; prompt?: unknown; text?: unknown }
    const title = String(row.title || row.name || '').trim()
    const prompt = String(row.prompt || row.text || '').trim()
    if (!title || !prompt) continue
    out.push({ title, prompt })
  }
  return out
}
