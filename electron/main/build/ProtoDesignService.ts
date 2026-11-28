import { usageJson } from '../dashboard/usageLedger'
import { isAcceptedPrototypeHtml, isDeliverablePrototypeHtml } from '../agent/protoHtmlValid'
import { fixHeaderRefs } from './protoChrome'
import { chatBody, type ApiMessage } from '../model/chatRequest'
import { readChatCredential } from '../model/ModelConfigService'
import { generateChatImage } from '../model/generateImage'
import { imageGenNote } from '../model/imageGenLog'
import { accountFile } from '../auth/userScope'
import { writeVaultText } from '../auth/VaultService'
import { readAgentSkill } from '../agent/readSkill'
import { emitProtoWork, type ProtoImageWork, type ProtoPageWork, type ProtoWork } from './protoWork'
import {
  appendMessages,
  nextMessageId,
  readMessages,
  readPanel,
  readPrototypePages,
  readProtoImages,
  readProtoKit,
  writeProtoKit,
  clearProtoKit,
  rememberProtoImages,
  type ProtoImagePrompt,
  type ProtoKit,
  writePrototypeHtml,
  writePrototypePages,
  type NeedPanelState,
  type ChatMsg,
  type PanelPage,
  type PrototypePageRecord
} from '../agent/buildSession'
import {
  fixBreadcrumbLinks,
  fixCardLinks,
  fixDeadLinks
} from '../../../src/utils/protoLinkGate'
import { beianText, fixBeian } from '../../../src/utils/protoAccept'
import { fixFloat, wechatKit } from '../../../src/utils/protoFloat'
import { designerPanel, logoSrc, wechatQrSrc, wishBlock } from '../agent/buildSession'
import { designMdBlockFor } from './protoDesignMd'
import { normalizePageLinks } from '../../../src/utils/protoNav'
import { nativeImage } from 'electron'
import { assemblePage, blockHtml, blockSpans, extractTag, insertBlockAfter, replaceBlock } from './protoAssemble'
import { blockShot, checkPage, draftBlockNames, draftBlockText, pageTextByBlock, type Issue, type PageCheckResult } from './protoChecks'
import { getMainWindow } from '../win'

const PROTO_FETCH_MS = 600_000
const PROTO_COMPLETION_TOKENS = 32_768

let protoStart: Promise<{ panel: NeedPanelState; html: string }> | null = null
let skipProtoImages = false

export function stopProtoImageJobs(): void {
  skipProtoImages = true
}

export function startProtoChat(): Promise<{ panel: NeedPanelState; html: string }> {
  if (!protoStart) {
    skipProtoImages = false
    protoStart = runProtoStart().finally(() => {
      protoStart = null
    })
  }
  return protoStart
}

/** 已存的页面补上右下角按钮，不重画、不调 AI。 */
export function refreshSavedFloats(): void {
  const pages = readPrototypePages()
  if (!pages.length) return
  const panel = readPanel()
  const wechat = wechatKit(panel, wechatQrSrc(panel))
  let changed = false
  const next = pages.map((page) => {
    if (!isDeliverablePrototypeHtml(page.html)) return page
    const html = fixFloat(page.html, wechat)
    if (html === page.html) return page
    changed = true
    return { ...page, html }
  })
  if (!changed) return
  writePrototypePages(next)
  publishPreview(next, panel)
  console.log('[proto] 已存页面补上右下角按钮', next.length)
}

export async function repairProtoPages(): Promise<{ panel: NeedPanelState; html: string }> {
  const panel = readPanel()
  const cred = readChatCredential('design')
  const html = await repairMissingProtoPages(cred, panel, readPrototypePages())
  if (isDeliverablePrototypeHtml(html)) writePrototypeHtml(html)
  return { panel: readPanel(), html: isDeliverablePrototypeHtml(html) ? html : '' }
}

/* ---------- SOP 提示词：resources/agents/global/skills/proto-sop.md 按 ## 切分 ---------- */

let sopCache: Map<string, string> | null = null

function sopSections(): Map<string, string> {
  if (sopCache) return sopCache
  const text = readAgentSkill('global/skills/proto-sop.md')
  const map = new Map<string, string>()
  const parts = text.split(/^## /m)
  for (const part of parts.slice(1)) {
    const nl = part.indexOf('\n')
    const head = (nl < 0 ? part : part.slice(0, nl)).trim()
    const body = nl < 0 ? '' : part.slice(nl + 1)
    map.set(head, `## ${head}\n${body}`.trim())
  }
  sopCache = map
  return map
}

function sopSection(key: string): string {
  const sections = sopSections()
  for (const [head, body] of sections) {
    if (head.startsWith(key)) return body
  }
  return ''
}

function sopSystem(step: '一' | '二' | '三' | '四' | '五'): string {
  const design = step === '五' ? '' : readAgentSkill('global/skills/frontend-design.md')
  return [sopSection('共通'), sopSection(step), design].filter(Boolean).join('\n\n')
}

/* ---------- 模型调用 ---------- */

type Cred = { url: string; model: string; apiKey: string }

type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

type DesignerReply = { content: string; think: string }

async function askPartsOnce(cred: Cred, system: string, parts: Part[], think: boolean): Promise<DesignerReply> {
  const res = await fetch(cred.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cred.apiKey}`,
      'Content-Type': 'application/json'
    },
    signal: AbortSignal.timeout(PROTO_FETCH_MS),
    body: JSON.stringify(
      chatBody(
        cred.url,
        cred.model,
        [
          { role: 'system', content: system },
          { role: 'user', content: parts as unknown as string }
        ] as ApiMessage[],
        { think, cap: 'official', maxCompletionTokens: PROTO_COMPLETION_TOKENS }
      )
    )
  })
  const body = (await usageJson(res, 'design')) as {
    error?: { message?: string }
    choices?: { finish_reason?: string; message?: { content?: string; reasoning_content?: string } }[]
  }
  if (!res.ok) throw new Error(body.error?.message || `原型设计师接口返回 ${res.status}`)
  if (body.choices?.[0]?.finish_reason === 'length') console.warn('[proto] 设计师输出被接口截断')
  const message = body.choices?.[0]?.message
  return { content: message?.content?.trim() || '', think: message?.reasoning_content?.trim() || '' }
}

async function askParts(cred: Cred, system: string, parts: Part[]): Promise<DesignerReply> {
  try {
    return await askPartsOnce(cred, system, parts, true)
  } catch (error) {
    if (!/thinking|reasoning_content|enable_thinking/i.test(errText(error))) throw error
    console.warn('[proto] 这个接口不收思考，改回只要正文')
    return askPartsOnce(cred, system, parts, false)
  }
}

function askDesigner(cred: Cred, system: string, user: string): Promise<DesignerReply> {
  return askParts(cred, system, [{ type: 'text', text: user }])
}

/* ---------- Logo 事实 ---------- */

type LogoFacts = { width: number; height: number; transparent: boolean; bg: string; main: string; lightShare: number; darkShare: number }

function lumOf(r: number, g: number, b: number): number {
  const ch = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)
}

/** 读 Logo 像素：底色（四角）、图形主色（像素桶最多的那一档）、浅色/深色像素各占多少 */
function logoFacts(panel: NeedPanelState): LogoFacts | null {
  const src = logoSrc(panel)
  if (!src) return null
  try {
    const img = nativeImage.createFromDataURL(src)
    const { width, height } = img.getSize()
    if (!width || !height) return null
    const bmp = img.toBitmap()
    const px = (x: number, y: number) => {
      const o = (y * width + x) * 4
      return { b: bmp[o], g: bmp[o + 1], r: bmp[o + 2], a: bmp[o + 3] }
    }
    const corners = [px(0, 0), px(width - 1, 0), px(0, height - 1), px(width - 1, height - 1)]
    const transparent = corners.every((c) => c.a < 40)
    const hex = (c: { r: number; g: number; b: number }) => '#' + [c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, '0')).join('')
    const bucket = new Map<string, number>()
    let total = 0
    let light = 0
    let dark = 0
    for (let k = 0; k + 3 < bmp.length; k += 4) {
      if (bmp[k + 3] < 40) continue
      const r = bmp[k + 2], g = bmp[k + 1], b = bmp[k]
      if (!transparent && Math.abs(r - corners[0].r) + Math.abs(g - corners[0].g) + Math.abs(b - corners[0].b) < 30) continue
      total += 1
      const lum = lumOf(r, g, b)
      if (lum > 0.55) light += 1
      else if (lum < 0.12) dark += 1
      const key = hex({ r: r & 0xe0, g: g & 0xe0, b: b & 0xe0 })
      bucket.set(key, (bucket.get(key) || 0) + 1)
    }
    const main = [...bucket].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
    return { width, height, transparent, bg: transparent ? '' : hex(corners[0]), main, lightShare: total ? light / total : 0, darkShare: total ? dark / total : 0 }
  } catch (error) {
    console.warn('[proto] 读 Logo 失败', errText(error))
    return null
  }
}

/** 设计师看不到图，只能靠这句话知道 Logo 长什么样 */
function logoNote(panel: NeedPanelState): string {
  const facts = logoFacts(panel)
  if (!facts) return ''
  const bg = facts.transparent ? '透明' : facts.bg
  const pct = (n: number) => `${Math.round(n * 100)}%`
  const mix = facts.transparent ? `，浅色像素占 ${pct(facts.lightShare)}、深色像素占 ${pct(facts.darkShare)}` : ''
  return `用户 Logo 图的事实：${facts.width}×${facts.height}px，底色${bg}${facts.main ? `，图形主色约 ${facts.main}` : ''}${mix}。`
}

function errText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/* ---------- 步骤一：整站设计稿 → ProtoKit ---------- */

const REQUIRED_VARS = [
  '--bg', '--surface', '--card', '--fg', '--body', '--muted', '--border', '--primary', '--primary-hover', '--on-primary',
  '--secondary', '--accent',
  '--surface-dark', '--surface-dark-elevated', '--on-dark', '--on-dark-soft',
  '--radius', '--radius-sm', '--radius-btn', '--radius-pill', '--shadow', '--shadow-hover',
  '--space-1', '--space-2', '--space-3', '--space-4', '--space-5', '--space-6', '--space-7', '--space-8',
  '--content-max', '--gutter', '--section-space', '--section-space-tight',
  '--fs-hero', '--fs-h1', '--fs-h2', '--fs-h3', '--fs-body', '--fs-small', '--fs-tag', '--font-sans'
]

function parseSiteMap(text: string): ProtoKit['siteMap'] {
  const marker = text.indexOf('【网站地图】')
  if (marker < 0) return []
  const rows: ProtoKit['siteMap'] = []
  for (const line of text.slice(marker).split('\n').slice(1)) {
    const trimmed = line.trim()
    if (!trimmed) break
    if (!trimmed.includes('|')) {
      if (rows.length) break
      continue
    }
    const cells = trimmed.split('|').map((c) => c.trim())
    if (cells.length < 4) continue
    const [name, file, navFile, purpose] = cells
    if (!name || !file) continue
    rows.push({ name, file, navFile: navFile || file, purpose })
  }
  return rows
}

function parseKit(text: string, panel: NeedPanelState): { kit: ProtoKit | null; missing: string[] } {
  const missing: string[] = []
  const siteMap = parseSiteMap(text)
  const css = text.match(/```css\s*([\s\S]*?)```/i)?.[1]?.trim() || ''
  const htmlBlock = text.match(/```html\s*([\s\S]*?)```/i)?.[1] || ''
  const header = extractTag(htmlBlock, 'header')
  const footer = extractTag(htmlBlock, 'footer')
  const samplesAt = htmlBlock.search(/<div\b[^>]*class=["'][^"']*\bs-samples\b/i)
  const samples = samplesAt >= 0 ? extractTag(htmlBlock.slice(samplesAt), 'div') : ''
  const classes = [...new Set([...css.matchAll(/\.(s-[a-z0-9-]+)/gi)].map((m) => m[1]))]
  for (const spec of panel.pages) {
    if (!siteMap.some((row) => row.name === spec.name)) missing.push(`网站地图缺「${spec.name}」`)
  }
  for (const v of REQUIRED_VARS) {
    if (!css.includes(v)) missing.push(`样板 CSS 缺 ${v}`)
  }
  if (!header) missing.push('缺顶栏 <header>')
  if (!footer) missing.push('缺页脚 <footer>')
  if (missing.length) return { kit: null, missing }
  return {
    kit: {
      siteMap,
      css,
      header: fillLogo(header, panel),
      footer: fillLogo(footer, panel),
      samples,
      classes,
      drafts: {}
    },
    missing
  }
}

async function ensureKit(cred: Cred, panel: NeedPanelState): Promise<ProtoKit> {
  const saved = readProtoKit()
  if (saved) return saved
  const designMd = await designMdBlockFor(panel)
  const base = [`需求：${JSON.stringify(designerPanel(panel))}`, wishBlock(panel), designMd, logoNote(panel)].filter(Boolean).join('\n\n')
  let last: string[] = []
  for (let attempt = 0; attempt < 3; attempt++) {
    const user = attempt && last.length ? `${base}\n\n上一版缺：${last.join('、')}` : base
    const t0 = Date.now()
    const reply = await askDesigner(cred, sopSystem('一'), user)
    const raw = reply.content
    console.log(`[proto] 整站设计稿用时 ${Math.round((Date.now() - t0) / 1000)} 秒，${raw.length} 字，思考 ${reply.think.length} 字`)
    logProtoReply('整站设计稿', attempt, raw, reply.think)
    const parsed = parseKit(raw, panel)
    if (parsed.kit) {
      writeProtoKit(parsed.kit)
      return parsed.kit
    }
    last = parsed.missing
    console.warn(`[proto] 整站设计稿第 ${attempt + 1}/3 次没交全：${last.join('；')}`)
  }
  throw new Error(`整站设计稿没交全：${last.join('；')}`)
}

/* ---------- 步骤二：页面设计稿 ---------- */

function siteMapLines(kit: ProtoKit): string {
  return kit.siteMap.map((row) => `${row.name} | ${row.file} | ${row.navFile} | ${row.purpose}`).join('\n')
}

function rootCssVars(css: string): string {
  const hit = css.match(/:root\s*\{[\s\S]*?\}/)
  return hit ? hit[0] : css.slice(0, 4000)
}

async function draftPage(cred: Cred, panel: NeedPanelState, kit: ProtoKit, spec: PanelPage, designMd: string): Promise<string> {
  if (kit.drafts[spec.name]) return kit.drafts[spec.name]
  const base = [
    spec.name,
    `这一页：${JSON.stringify({ name: spec.name, kind: spec.kind, brief: spec.brief })}`,
    `网站地图：\n${siteMapLines(kit)}`,
    `样板 HTML：\n${kit.samples}`,
    `样板零件：${kit.classes.join('、')}`,
    wishBlock(panel),
    designMd
  ].filter(Boolean).join('\n\n')
  let draft = ''
  for (let attempt = 0; attempt < 2; attempt++) {
    const t0 = Date.now()
    const reply = await askDesigner(cred, sopSystem('二'), base)
    draft = reply.content
    console.log(`[proto] 「${spec.name}」页面设计稿用时 ${Math.round((Date.now() - t0) / 1000)} 秒，${draft.length} 字，思考 ${reply.think.length} 字`)
    logProtoReply(`${spec.name}-设计稿`, attempt, draft, reply.think)
    if (draftBlockNames(draft).length) break
    console.warn(`[proto] 「${spec.name}」设计稿没有 ### 板块名，再来一次`)
  }
  kit.drafts[spec.name] = draft
  writeProtoKit(kit)
  return draft
}

/* ---------- 步骤三：写代码 ---------- */

function parseCodeReply(raw: string): { sections: string; images: ProtoImagePrompt[] } {
  const fenced = raw.match(/```html\s*([\s\S]*?)```/i)?.[1] || ''
  const images: ProtoImagePrompt[] = []
  try {
    const obj = JSON.parse(raw.match(/\{[\s\S]*?\}(?=\s*```|$)/)?.[0] || '{}') as { images?: ProtoImagePrompt[] }
    if (Array.isArray(obj.images)) images.push(...obj.images.filter((i) => i && i.id && i.prompt))
  } catch {
    // 图片 JSON 坏了就只丢图，不丢页面
  }
  return { sections: fenced.trim(), images }
}

async function codePage(cred: Cred, panel: NeedPanelState, kit: ProtoKit, spec: PanelPage, draft: string): Promise<{ sections: string; images: ProtoImagePrompt[] }> {
  const base = [
    spec.name,
    `这一页的设计稿：\n${draft}`,
    `网站地图：\n${siteMapLines(kit)}`,
    `样板 HTML：\n${kit.samples}`,
    `样板 CSS 变量：\n${rootCssVars(kit.css)}`,
    `样板零件：${kit.classes.join('、')}`,
    wishBlock(panel)
  ].filter(Boolean).join('\n\n')
  let images: ProtoImagePrompt[] = []
  for (let attempt = 0; attempt < 3; attempt++) {
    const user = attempt ? `${base}\n\n上一版没有交出 section` : base
    const t0 = Date.now()
    const reply = await askDesigner(cred, sopSystem('三'), user)
    const raw = reply.content
    console.log(`[proto] 「${spec.name}」写代码用时 ${Math.round((Date.now() - t0) / 1000)} 秒，${raw.length} 字，思考 ${reply.think.length} 字`)
    logProtoReply(`${spec.name}-代码`, attempt, raw, reply.think)
    const parsed = parseCodeReply(raw)
    images = parsed.images
    if (blockSpans(parsed.sections).length) return parsed
    console.warn(`[proto] 「${spec.name}」第 ${attempt + 1}/3 次没交出 section`)
  }
  return { sections: '', images }
}

/* ---------- 检查与改块 ---------- */

async function checkWishes(cred: Cred, panel: NeedPanelState, pageName: string, sectionsHtml: string): Promise<Issue[]> {
  const must = panel.must || []
  const not = panel.mustNot || []
  if (!must.length && !not.length) return []
  const user = [
    pageName,
    must.length ? `要：${must.join('；')}` : '',
    not.length ? `不要：${not.join('；')}` : '',
    pageTextByBlock(sectionsHtml)
  ].filter(Boolean).join('\n\n')
  try {
    const reply = await askDesigner(cred, sopSystem('五'), user)
    const raw = reply.content
    logProtoReply(`${pageName}-核对`, 0, raw, reply.think)
    const list = JSON.parse(raw.match(/\[[\s\S]*\]/)?.[0] || '[]') as { item?: string; kind?: string; block?: string; why?: string }[]
    if (!Array.isArray(list)) return []
    return list.flatMap((row): Issue[] => {
      const item = String(row.item || '').trim()
      const kind = row.kind === 'must' || row.kind === 'mustNot' ? row.kind : ''
      if (!kind || !(kind === 'must' ? must : not).includes(item)) return []
      return [{
        block: String(row.block || '').trim(),
        kind: 'wish',
        detail: kind === 'mustNot' ? `用户明确不要「${item}」：${row.why || ''}` : `用户明确要「${item}」：${row.why || ''}`
      }]
    })
  } catch (error) {
    console.warn('[proto] 要与不要核对失败', pageName, errText(error))
    return []
  }
}

function issuesOf(result: PageCheckResult, block: string): Issue[] {
  return result.issues.filter((issue) => issue.block === block)
}

/** 把一块交给 SOP 四重写；交回单个同 data-block 的 section，没交回就空串 */
export async function rewriteProtoBlock(
  cred: Cred,
  kit: ProtoKit,
  pageName: string,
  blockName: string,
  currentHtml: string,
  draft: string,
  issues: Issue[],
  shots: string[]
): Promise<string> {
  const parts: Part[] = [
    {
      type: 'text',
      text: [
        pageName,
        `这一页的设计稿：\n${draftBlockText(draft, blockName) || `### ${blockName}`}`,
        `网站地图：\n${siteMapLines(kit)}`,
        `样板 HTML：\n${kit.samples}`,
        `样板 CSS 变量：\n${rootCssVars(kit.css)}`,
        `样板零件：${kit.classes.join('、')}`,
        `问题：\n${issues.map((row) => `- ${row.detail}`).join('\n')}`,
        ...(currentHtml ? [`这一块现在的 HTML：\n${currentHtml}`] : [])
      ].join('\n\n')
    },
    ...shots.map((url) => ({ type: 'image_url' as const, image_url: { url } }))
  ]
  let raw = ''
  let think = ''
  try {
    const reply = await askParts(cred, sopSystem('四'), parts)
    raw = reply.content
    think = reply.think
  } catch (error) {
    console.warn('[proto] 这一块重写失败', blockName, errText(error))
    return ''
  }
  logProtoReply(`${pageName}-改块-${blockName}`, 0, raw, think)
  const section = extractTag(raw.match(/```html\s*([\s\S]*?)```/i)?.[1] || raw, 'section')
  if (!section) {
    console.warn('[proto] 改块交回来的不是完整 section', blockName)
    return ''
  }
  const backName = section.match(/\sdata-block\s*=\s*["']([^"']*)["']/i)?.[1] || ''
  if (backName !== blockName) {
    console.warn(`[proto] 改块 data-block 名对不上（要 ${blockName}，交回 ${backName || '空'}），保留原块`)
    return ''
  }
  return section
}

/** 出问题的块交给 SOP 四重写：最多两轮，每轮最多 4 块；重写后没变好保留原块 */
async function fixBlocks(
  cred: Cred,
  panel: NeedPanelState,
  kit: ProtoKit,
  pageName: string,
  file: string,
  sections: string,
  draft: string,
  onStep?: (step: string) => void
): Promise<{ sections: string; left: Issue[] }> {
  const order = draftBlockNames(draft)
  onStep?.('检查')
  let checked = await runPageChecks(kit, panel, pageName, file, sections, draft)
  let wishes = await checkWishes(cred, panel, pageName, sections)
  for (let round = 0; round < 2; round++) {
    onStep?.(`改块 第${round + 1}轮`)
    const named = checked.issues.filter((issue) => issue.block)
    if (!named.length) break
    const counts = new Map<string, Issue[]>()
    for (const issue of named) counts.set(issue.block, [...(counts.get(issue.block) || []), issue])
    const targets = [...counts.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 4)
    console.warn(`[proto] 「${pageName}」第 ${round + 1}/2 轮改块：${targets.map(([b, rows]) => `${b}（${rows.length} 条）`).join('、')}`)
    let changed = false
    for (const [name, rows] of targets) {
      const current = blockHtml(sections, name)
      const missing = !current
      const block = checked.report.blocks.find((b) => b.name === name)
      const shots = block ? [blockShot(checked.report, 1280, block), blockShot(checked.report, 375, block)].filter(Boolean) : []
      const told = [...rows, ...wishes.filter((issue) => issue.block === name)]
      const section = await rewriteProtoBlock(cred, kit, pageName, name, current, draft, told, shots)
      if (!section) continue
      const candidate = missing
        ? insertBlockAfter(sections, [...order].reverse().find((n) => order.indexOf(n) < order.indexOf(name) && blockHtml(sections, n)) || '', section)
        : replaceBlock(sections, name, section)
      onStep?.('检查')
      const recheck = await runPageChecks(kit, panel, pageName, file, candidate, draft)
      const before = issuesOf(checked, name).length
      const after = issuesOf(recheck, name).length
      if (after > before || recheck.issues.length > checked.issues.length) {
        console.warn(`[proto] 重写后没变好（这一块 ${before}→${after} 条，整页 ${checked.issues.length}→${recheck.issues.length} 条），保留原块`, name)
        continue
      }
      console.log(`[proto] 「${name}」已改：${before}→${after} 条`)
      sections = candidate
      checked = recheck
      wishes = wishes.filter((issue) => issue.block !== name)
      changed = true
    }
    if (!changed) break
  }
  const wishesAfter = await checkWishes(cred, panel, pageName, sections)
  return { sections, left: [...checked.issues, ...wishesAfter] }
}

/** 渲染 + 静态 + 草稿对比，不调模型 */
export async function runPageChecks(kit: ProtoKit, panel: NeedPanelState, pageName: string, file: string, sections: string, draft: string): Promise<PageCheckResult> {
  const html = assemblePage(kit, { name: pageName, file }, sections, panel)
  return checkPage(html, { sectionsHtml: sections, kitClasses: kit.classes, draft })
}

/* ---------- 页面交付链 ---------- */

function withPage(routes: PrototypePageRecord[], page: PrototypePageRecord): PrototypePageRecord[] {
  return [...routes.filter((row) => row.name !== page.name), page]
}

function specOf(page: PrototypePageRecord, spec: PanelPage | undefined): PanelPage {
  return spec || { name: page.name, brief: '', kind: '' }
}

/** 拼装后的页面收尾：占位符、链接、备案号、右下角按钮、顶栏链接 */
export function tidyPage(page: PrototypePageRecord, spec: PanelPage | undefined, panel: NeedPanelState, routes: PrototypePageRecord[]): PrototypePageRecord {
  let html = fixBarePlaceholders(page.html)
  html = fixBreadcrumbLinks(html, specOf(page, spec), panel.pages, withPage(routes, { ...page, html }))
  const file = page.file || ''
  html = fixCardLinks(html, specOf(page, spec), panel.pages, withPage(routes, { ...page, html, file }))
  html = fixDeadLinks(html, panel.pages, withPage(routes, { ...page, html, file }))
  html = fixBeian(html, beianText(JSON.stringify(panel)))
  html = fixFloat(html, wechatKit(panel, wechatQrSrc(panel)))
  html = fixHeaderRefs(html, withPage(routes, { ...page, html, file }), file)
  const next = { ...page, html }
  return normalizePageLinks(withPage(routes, next)).find((row) => row.name === page.name) || next
}

/** 占位符被当成文字写在标签中间（<div>{{id}}</div>）：预览会把图地址显示成一串字符，改成 img */
function fixBarePlaceholders(html: string): string {
  return html.replace(/>(\s*)\{\{([a-z0-9-]+)\}\}(\s*)</gi, (_m, a: string, id: string, b: string) => `>${a}<img src="{{${id}}}" alt="" style="display:block;width:100%;height:100%;object-fit:cover">${b}<`)
}

/** 顶栏、页脚品牌位的 {{logo}}：有用户 Logo 就填真图（data URL），没有就把这张 img 去掉只留文字商标 */
function fillLogo(html: string, panel: NeedPanelState): string {
  if (!/\{\{logo\}\}/i.test(html)) return html
  const src = logoSrc(panel)
  if (src) return html.replace(/\{\{logo\}\}/gi, src)
  return html.replace(/<img\b[^>]*\{\{logo\}\}[^>]*>/gi, '').replace(/\{\{logo\}\}/gi, '')
}

function pushProtoNote(text: string): void {
  const message: ChatMsg = { id: nextMessageId(readMessages('proto')), role: 'ai', text }
  appendMessages('proto', [message])
  getMainWindow()?.webContents.send('jz:build:chatPush', { phase: 'proto' as const, message })
}

/** 每次模型原始回答都存一份，思考和正文分开存。思考同时进原型对话，点「思考」能展开。 */
function logProtoReply(label: string, attempt: number, content: string, think = ''): void {
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const name = label.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 40)
    const thought = think.trim() || '（这次接口没有返回思考）'
    writeVaultText(accountFile(`proto-replies/${stamp}-${name}-${attempt + 1}.txt`), content)
    writeVaultText(accountFile(`proto-replies/${stamp}-${name}-${attempt + 1}-思考.txt`), thought)
    const message: ChatMsg = { id: nextMessageId(readMessages('proto')), role: 'ai', text: label, think: thought }
    appendMessages('proto', [message])
    getMainWindow()?.webContents.send('jz:build:chatPush', { phase: 'proto' as const, message })
  } catch (error) {
    console.warn('[proto] 原始回答没存下', label, errText(error))
  }
}

/* ---------- 单页流程：二稿 → 三码 → 拼装 → 检查改块 → 收尾 ---------- */

async function buildOnePage(
  cred: Cred,
  panel: NeedPanelState,
  kit: ProtoKit,
  spec: PanelPage,
  designMd: string,
  routes: PrototypePageRecord[],
  onStep?: (step: string) => void
): Promise<{ page: PrototypePageRecord | null; images: ProtoImagePrompt[] }> {
  const mapRow = kit.siteMap.find((row) => row.name === spec.name)
  const file = mapRow?.file || (spec.name === '首页' ? 'index.html' : '')
  if (!file) {
    console.warn('[proto] 网站地图里没有这一页的文件名，跳过', spec.name)
    return { page: null, images: [] }
  }
  onStep?.('写设计稿')
  const draft = await draftPage(cred, panel, kit, spec, designMd)
  onStep?.('写代码')
  const coded = await codePage(cred, panel, kit, spec, draft)
  let sections = fillLogo(fixBarePlaceholders(coded.sections), panel)
  if (!blockSpans(sections).length) return { page: null, images: coded.images }
  const fixed = await fixBlocks(cred, panel, kit, spec.name, file, sections, draft, onStep)
  sections = fixed.sections
  if (fixed.left.filter((issue) => issue.block).length) {
    const rows = fixed.left.filter((issue) => issue.block).slice(0, 6)
    pushProtoNote([`「${spec.name}」还有这些没改好，可以在预览里选中那一块让我改：`, ...rows.map((row) => `- ${row.block}：${row.detail}`)].join('\n'))
  }
  const assembled = assemblePage(kit, { name: spec.name, file }, sections, panel)
  const tidied = tidyPage({ name: spec.name, html: assembled, file }, spec, panel, routes)
  return { page: tidied, images: coded.images }
}

function fallbackPage(panel: NeedPanelState): string {
  const primary = panel.colors.find((item) => item.label === '主色')?.color || '#1747FF'
  const blocks = panel.pages
    .map((page) => `<section><h2>${page.name}</h2><p>${page.brief || ''}</p></section>`)
    .join('')
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${panel.brand}</title>
<style>body{margin:0;font-family:sans-serif;color:#111}header,section,footer{padding:48px 8vw}header{background:${primary};color:#fff}h1{margin:0 0 12px}</style>
</head><body><header><h1>${panel.brand}</h1><p>${panel.slogan}</p></header>${blocks}<footer><p>${panel.brand}</p></footer></body></html>`
}

function pickHomeHtml(pages: PrototypePageRecord[], panel: NeedPanelState): string {
  const home = pages.find((p) => p.name === '首页' && isAcceptedPrototypeHtml(p.html))
  if (home) return home.html
  const any = pages.find((p) => isAcceptedPrototypeHtml(p.html))
  if (any) return any.html
  const layout = pages.find((p) => p.name === '首页' && isDeliverablePrototypeHtml(p.html))
  if (layout) return layout.html
  const layoutAny = pages.find((p) => isDeliverablePrototypeHtml(p.html))
  if (layoutAny) return layoutAny.html
  return fallbackPage(panel)
}

function homeFirst<T extends { name: string }>(list: T[]): T[] {
  return [...list.filter((p) => p.name === '首页'), ...list.filter((p) => p.name !== '首页')]
}

function publishPreview(pages: PrototypePageRecord[], panel: NeedPanelState): void {
  const html = pickHomeHtml(pages, panel)
  if (isDeliverablePrototypeHtml(html) && !html.includes('header,section,footer{padding:48px')) {
    writePrototypeHtml(html)
  }
}

/* ---------- 图片占位与生图（保持不变） ---------- */

function collectPlaceholderIds(html: string): string[] {
  return [...new Set([...html.matchAll(/\{\{([a-z0-9-]+)\}\}/gi)].map((m) => m[1]))]
}

function bodyPlaceholderIds(html: string): string[] {
  const outside = html
    .split(/(<style[\s>][\s\S]*?<\/style>)/gi)
    .filter((part) => !/^<style/i.test(part))
    .join('')
  return collectPlaceholderIds(outside)
}

function urlPlaceholderIds(html: string): string[] {
  return [...new Set([...html.matchAll(/url\(\s*\{\{([a-z0-9-]+)\}\}\s*\)/gi)].map((found) => found[1]))]
}

function inferImagePrompts(html: string, brand: string): ProtoImagePrompt[] {
  return collectPlaceholderIds(html).map((id) => ({
    id,
    prompt: `Professional website photography for ${brand}, theme ${id.replace(/-/g, ' ')}, modern clean composition, soft lighting, no text overlay, no logo, high quality`
  }))
}

function replacePlaceholderOutsideStyle(html: string, id: string, replacement: string): string {
  return html
    .split(/(<style[\s>][\s\S]*?<\/style>)/gi)
    .map((part) => (/^<style/i.test(part) ? part : part.split(`{{${id}}}`).join(replacement)))
    .join('')
}

const STYLE_FALLBACK = 'linear-gradient(135deg,#eef2ff,#f8fafc)'

function softenStyleBlockPlaceholders(html: string): string {
  return html.replace(/<style[\s>][\s\S]*?<\/style>/gi, (block) =>
    block
      .replace(/url\(\s*\{\{[a-z0-9-]+\}\}\s*\)/gi, STYLE_FALLBACK)
      .replace(/url\(\s*linear-gradient\(135deg,#eef2ff,#f8fafc\)\s*\)/gi, STYLE_FALLBACK)
      .replace(/\{\{[a-z0-9-]+\}\}/gi, STYLE_FALLBACK)
  )
}

function replaceUrlPlaceholder(html: string, id: string, src: string): string {
  return html.replace(new RegExp(`url\\(\\s*\\{\\{${id}\\}\\}\\s*\\)`, 'gi'), `url("${src}")`)
}

async function rewordImagePrompt(prompt: string): Promise<string> {
  const reply = await askDesigner(readChatCredential('design'), '', prompt)
  logProtoReply('配图说法', 0, reply.content, reply.think)
  return reply.content.replace(/^```\w*\s*|\s*```$/g, '').trim() || prompt
}

/** 生一张图，被判敏感时换个说法再试一次；生不出来返回空串 */
async function drawImage(image: ProtoImagePrompt, index: number, total: number): Promise<string> {
  let prompt = image.prompt
  let reworded = false
  for (let attempt = 0; attempt < 2; attempt++) {
    const label = `${image.id}（第 ${index + 1}/${total} 张，第 ${attempt + 1}/2 次）`
    try {
      const generated = await generateChatImage(prompt, label, { cutout: Boolean(image.cutout) })
      const mime = generated.bytes[0] === 0x89 ? 'image/png' : 'image/jpeg'
      return `data:${mime};base64,${generated.bytes.toString('base64')}`
    } catch (error) {
      if (reworded || !/sensitive|敏感/i.test(errText(error))) continue
      reworded = true
      imageGenNote(`[生图] ${image.id} 被判可能含敏感内容，原描述：${prompt}`)
      prompt = await rewordImagePrompt(prompt).catch((e) => {
        imageGenNote(`[生图] ${image.id} 换说法失败 ${errText(e)}`)
        return prompt
      })
      imageGenNote(`[生图] ${image.id} 换了说法：${prompt}`)
    }
  }
  return ''
}

function pagePlaceholderIds(html: string): string[] {
  return [...new Set([...bodyPlaceholderIds(html), ...urlPlaceholderIds(html)])]
}

export type ProtoImageFill = { total: number; drawn: number; missing: string[] }

/** 确认原型后统一生图：各页占位汇总去重，同一个 id 只生一次，填回所有页；没生出来的再补一轮 */
export async function fillProtoImages(onEach?: (done: number, total: number) => void): Promise<ProtoImageFill> {
  skipProtoImages = false
  const panel = readPanel()
  const pages = readPrototypePages()
  const ids = [...new Set(pages.flatMap((page) => pagePlaceholderIds(page.html)))]
  if (!ids.length) return { total: 0, drawn: 0, missing: [] }
  const known = new Map(readProtoImages().map((row) => [row.id, row]))
  const srcs = new Map<string, string>()
  imageGenNote(`[生图] 确认原型，统一生图 ${ids.length} 张`)
  onEach?.(0, ids.length)
  for (let round = 0; round < 2 && srcs.size < ids.length && !skipProtoImages; round++) {
    if (round) imageGenNote(`[生图] 还缺 ${ids.length - srcs.size} 张，再补一轮`)
    for (let index = 0; index < ids.length; index++) {
      if (skipProtoImages) break
      const id = ids[index]
      if (srcs.has(id)) continue
      const image = known.get(id) || inferImagePrompts(`{{${id}}}`, panel.brand)[0]
      const src = await drawImage(image, index, ids.length)
      if (src) srcs.set(id, src)
      onEach?.(srcs.size, ids.length)
    }
  }
  const next = pages.map((page) => {
    let html = page.html
    for (const [id, src] of srcs) {
      html = replaceUrlPlaceholder(html, id, src)
      html = replacePlaceholderOutsideStyle(html, id, src)
    }
    html = softenStyleBlockPlaceholders(html)
    return html === page.html ? page : { ...page, html }
  })
  writePrototypePages(next)
  publishPreview(next, panel)
  const missing = ids.filter((id) => !srcs.has(id))
  if (missing.length) imageGenNote(`[生图] 放弃 ${missing.join('、')}`)
  for (const page of next) {
    const left = pagePlaceholderIds(page.html)
    if (left.length) console.warn(`[proto] 「${page.name}」还有图片没生成：${left.join('、')}`)
  }
  return { total: ids.length, drawn: srcs.size, missing }
}

/* ---------- 主流程 ---------- */

function simpleHomeOnly(): boolean {
  return process.env.JZ_PROTO_SIMPLE === '1'
}

async function runSimpleHome(): Promise<{ panel: NeedPanelState; html: string }> {
  const panel = readPanel()
  const cred = readChatCredential('design')
  console.log('[proto] 简单规则，只生成首页')
  const kit = await ensureKit(cred, panel)
  const home = panel.pages.find((page) => page.name === '首页') || { name: '首页', kind: '宣传页', brief: panel.slogan || '' }
  const designMd = await designMdBlockFor(panel)
  const built = await buildOnePage(cred, panel, kit, home, designMd, [])
  const html = built.page?.html || ''
  if (html) {
    writePrototypePages([{ name: built.page?.name || '首页', html, file: built.page?.file || 'index.html' }])
    writePrototypeHtml(html)
  }
  rememberProtoImages(built.images)
  console.log('[proto] 简单首页', html ? '已写入' : '未通过', html.length)
  return { panel: readPanel(), html }
}

async function runProtoStart(): Promise<{ panel: NeedPanelState; html: string }> {
  if (process.env.JZ_PROTO_LOCAL === '1') return runLocalProtoStart()
  if (process.env.JZ_PROTO_COZE === '1') {
    const { runCozePrototype } = await import('./cozeProto')
    return runCozePrototype()
  }
  const { runProtoAgent } = await import('./protoAgent')
  return runProtoAgent()
}

async function runLocalProtoStart(): Promise<{ panel: NeedPanelState; html: string }> {
  if (simpleHomeOnly()) return runSimpleHome()
  const panel = readPanel()
  const cred = readChatCredential('design')
  let kit = readProtoKit()
  // kit 的网站地图盖不住需求里的页：样板过期，整站重画
  if (kit && panel.pages.some((spec) => !kit!.siteMap.some((row) => row.name === spec.name))) {
    console.warn('[proto] 需求里的页面和样板的网站地图对不上，整站重画')
    clearProtoKit()
    kit = null
  }
  // 整站重画时：旧页先留着给用户看，新页画好一页顶掉一页；没画完就保留新旧混合
  const saved = readPrototypePages().filter((page) => isDeliverablePrototypeHtml(page.html))
  const oldPages: PrototypePageRecord[] = kit ? [] : saved
  let mergedPages: PrototypePageRecord[] = kit ? saved : []
  const savedNames = new Set(mergedPages.map((page) => page.name))
  const order = homeFirst(panel.pages)
  const imageMap = new Map<string, ProtoImagePrompt>()
  const pageStates: ProtoPageWork[] = panel.pages.map((page) => ({
    name: page.name,
    state: savedNames.has(page.name) ? 'shown' : oldPages.some((row) => row.name === page.name) ? 'stale' : 'wait'
  }))
  const imageStates: ProtoImageWork[] = []
  let coding = true
  let step: string | undefined
  const snapshot = (page?: { name: string; html: string }): ProtoWork => ({
    pages: pageStates.map((item) => ({ ...item })),
    images: imageStates.map((item) => ({ ...item })),
    coding,
    step,
    page
  })
  const push = (page?: { name: string; html: string }) => emitProtoWork(snapshot(page))
  const forSave = (): PrototypePageRecord[] => [
    ...mergedPages,
    ...oldPages.filter((row) => !mergedPages.some((page) => page.name === row.name))
  ]
  const store = (page: PrototypePageRecord): void => {
    mergedPages = [...mergedPages.filter((row) => row.name !== page.name), page]
    writePrototypePages(forSave())
    publishPreview(forSave(), panel)
    push({ name: page.name, html: page.html })
  }
  const onStep = (s: string): void => {
    step = s
    push()
  }

  step = '整站设计稿'
  push()
  kit = await ensureKit(cred, panel)
  const designMd = await designMdBlockFor(panel)

  const drawPage = async (spec: PanelPage): Promise<void> => {
    const slot = pageStates.find((item) => item.name === spec.name)
    if (slot) slot.state = 'writing'
    step = undefined
    push()
    console.log(`[proto] 画「${spec.name}」`)
    const built = await buildOnePage(cred, panel, kit as ProtoKit, spec, designMd, mergedPages, onStep)
    for (const img of built.images) {
      if (img.id && img.prompt) imageMap.set(img.id, img)
    }
    rememberProtoImages(built.images)
    if (built.page) {
      store(built.page)
      if (slot) slot.state = 'shown'
    } else {
      if (slot) slot.state = 'wait'
      push()
    }
  }

  try {
    if (!panel.pages.length) throw new Error('panel.pages 为空')
    for (const spec of order) {
      if (savedNames.has(spec.name)) continue
      await drawPage(spec)
    }
  } catch (error) {
    console.error('[proto] 画页失败，未完成的页会继续补', error instanceof Error ? error.message : error)
  }

  coding = false
  step = undefined
  push()

  for (let round = 0; round < 4; round++) {
    const missing = order.filter((spec) => !mergedPages.some((row) => row.name === spec.name && isDeliverablePrototypeHtml(row.html)))
    if (!missing.length) break
    console.log(`[proto] 未完成，继续工作 ${round + 1}/4`, missing.map((page) => page.name).join('、'))
    const had = mergedPages.filter((row) => isDeliverablePrototypeHtml(row.html)).length
    coding = true
    for (const spec of missing) {
      try {
        await drawPage(spec)
      } catch (error) {
        console.warn('[proto] 补画失败', spec.name, errText(error))
      }
    }
    coding = false
    step = undefined
    push()
    const gained = mergedPages.filter((row) => isDeliverablePrototypeHtml(row.html)).length
    if (gained <= had) break
  }
  const missing = panel.pages.filter((spec) => !mergedPages.some((page) => page.name === spec.name && isDeliverablePrototypeHtml(page.html)))
  if (missing.length) throw new Error(`原型尚未交全，已有页面保留为草稿；缺少：${missing.map((page) => page.name).join('、')}`)
  writePrototypePages(forSave())
  const html = pickHomeHtml(forSave(), panel)
  publishPreview(forSave(), panel)
  return { panel: readPanel(), html }
}

async function repairMissingProtoPages(
  cred: { url: string; model: string; apiKey: string },
  panel: NeedPanelState,
  existing: PrototypePageRecord[]
): Promise<string> {
  let kit = readProtoKit()
  if (kit && panel.pages.some((spec) => !kit!.siteMap.some((row) => row.name === spec.name))) {
    console.warn('[proto] 需求里的页面和样板的网站地图对不上，整站重画')
    clearProtoKit()
    kit = null
  }
  // 样板过期时旧页先留着，画好一页顶掉一页
  const oldPages = kit ? [] : existing.filter((p) => isDeliverablePrototypeHtml(p.html))
  const map = new Map(kit ? existing.map((p) => [p.name, p]) : [])
  const need = panel.pages.filter((p) => {
    const row = map.get(p.name)
    return !row || !isDeliverablePrototypeHtml(row.html)
  })
  if (!need.length) return pickHomeHtml([...map.values()], panel)
  console.log('[proto] 自动补跑页面', need.map((p) => p.name).join('、'))
  const designMd = await designMdBlockFor(panel)
  const useKit = kit || (await ensureKit(cred, panel))
  let merged = [...map.values()]
  const forSave = (): PrototypePageRecord[] => [
    ...merged,
    ...oldPages.filter((row) => !merged.some((page) => page.name === row.name))
  ]
  for (const spec of homeFirst(need)) {
    try {
      const built = await buildOnePage(cred, panel, useKit, spec, designMd, merged)
      rememberProtoImages(built.images)
      if (built.page) {
        merged = [...merged.filter((row) => row.name !== spec.name), built.page]
        writePrototypePages(forSave())
      }
    } catch (error) {
      console.warn('[proto] 补画失败', spec.name, errText(error))
    }
  }
  return pickHomeHtml(forSave(), panel)
}
