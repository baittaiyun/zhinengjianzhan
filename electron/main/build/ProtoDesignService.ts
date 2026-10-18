import { readAgentSkill } from '../agent/readSkill'
import { usageJson } from '../dashboard/usageLedger'
import { hasSiteFooter, hasSiteHeader, isAcceptedPrototypeHtml, isCompletePrototypeHtml, isDeliverablePrototypeHtml } from '../agent/protoHtmlValid'
import { applySiteChrome, chromeFromPage, composePage, fixHeaderRefs, type SiteChrome } from './protoChrome'
import { closePage } from '../agent/protoHtmlExtract'
import { parseDesignBatch, type ProtoDesignBatch } from '../agent/protoParse'
import { chatBody } from '../model/chatRequest'
import { readChatCredential } from '../model/ModelConfigService'
import { generateChatImage } from '../model/generateImage'
import { imageGenNote } from '../model/imageGenLog'
import { accountFile } from '../auth/userScope'
import { writeVaultText } from '../auth/VaultService'
import { appendPageStyle, cleanPatchCss, cssGap, pageStyleText } from './protoCssGap'
import { emitProtoWork, type ProtoImageWork, type ProtoPageWork, type ProtoWork } from './protoWork'
import {
  appendMessages,
  nextMessageId,
  readMessages,
  readPanel,
  readPrototypePages,
  readProtoImages,
  rememberProtoImages,
  writePrototypeHtml,
  writePrototypePages,
  type NeedPanelState,
  type ChatMsg,
  type PanelPage,
  type PrototypePageRecord
} from '../agent/buildSession'
import { BLOCK_NAME, blockSpans, blocksToName, fillItems, fixBlockNames, formWishes, hasRealForm, markIssuesByBlock, markProblems } from '../../../src/utils/protoMarks'
import {
  auditPrototypeLinks,
  breadcrumbGateReasons,
  crumbSpan,
  englishFileReasons,
  englishPageFile,
  fixBreadcrumbLinks,
  homepagePileSections,
  detailFiles,
  fixCardLinks,
  deadLinkReasons,
  fixDeadLinks,
  fixSearchForms,
  fixSearchNav,
  knownPageFiles,
  listDetailLinkReasons,
  prototypeLinkGateReasons,
  searchPageReasons
} from '../../../src/utils/protoLinkGate'
import { beianText, emojiByBlock, fixBeian } from '../../../src/utils/protoAccept'
import { fixFloat, packPart, unpackPart, wechatKit } from '../../../src/utils/protoFloat'
import { designerPanel, wechatQrSrc, wishBlock } from '../agent/buildSession'
import { briefOps, checkInteractions, fitHeader, hideOnNarrowCss, mobileHeaderAt375, overflowAt, sparseSections, tightenSparseCss, type HeaderFit, type OpResult } from './protoRenderCheck'
import { navFileByName, normalizePageLinks } from '../../../src/utils/protoNav'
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

/** 已存的页面补上统一的进场动效和右下角按钮，不重画、不调 AI */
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
  console.log('[proto] 已存页面补上进场动效和右下角按钮', next.length)
}

export async function repairProtoPages(): Promise<{ panel: NeedPanelState; html: string }> {
  const panel = readPanel()
  const cred = readChatCredential('design')
  const html = await repairMissingProtoPages(cred, panel, readPrototypePages())
  logBreadcrumbAudit(readPrototypePages(), panel)
  reportWishLeft(readPrototypePages())
  if (isDeliverablePrototypeHtml(html)) writePrototypeHtml(html)
  return { panel: readPanel(), html: isDeliverablePrototypeHtml(html) ? html : '' }
}

function splitProtoBatches(pages: PanelPage[]): PanelPage[][] {
  return pages.map((p) => [p])
}

function simpleHomeOnly(): boolean {
  return process.env.JZ_PROTO_SIMPLE === '1'
}

function protoSystemPrompt(panel: NeedPanelState): string {
  if (simpleHomeOnly()) {
    return [
      '只做这一站的官网首页。',
      '只输出一个 JSON，不要 markdown，不要 emoji，不要其他页面。',
      'pages 只有一项，name 是首页。html 必须从 <!DOCTYPE html> 写到 </html>，样式写在页面内的 style 里。',
      '页面要有顶栏、首屏和页脚。不要外链样式，不要图片占位符。',
      `需求：${JSON.stringify({ brand: panel.brand, slogan: panel.slogan, industry: panel.industry, colors: panel.colors, columns: panel.columns })}`
    ].join('\n')
  }
  return [
    wishBlock(panel),
    readAgentSkill('global/skills/content-policy.md'),
    readAgentSkill('global/skills/proto.md'),
    readAgentSkill('global/skills/page-design.md'),
    '首页由你画完整页面：从 <!DOCTYPE html> 写到 </html>，带全站顶栏 header（导航项用 panel.columns，链到英文 .html，首页是 index.html）和页脚 footer。顶栏搜索框里的放大镜做成 <button type="submit">；导航文字写 white-space:nowrap，720px 到 1280px 之间任何宽度导航项都只占一行，不够宽先藏搜索框，再不够就提前换成菜单按钮。程序会把首页的顶栏、页脚和样式原样复制到其他页，但复制过去的只有首页写过的样式。其他页你只交正文：先一个小 JSON（pages 仅 1 项，含 name 和英文 file，html 可留空；images 仅该页 {{id}}），紧接着用 ```html 围住正文。正文开头写一段 <style>，这一页自己新用的 class 都要在里面写全样式（含响应式），颜色只用首页 :root 里的变量，不重新定义 :root，不写 header、nav、footer 的样式。不要自己写 header、nav、footer，不要外链 site.css。file 只用小写、数字和连字符，例如 products.html。首页的 file 是 index.html。',
    '页面正文、注释和对话里不要写出技能、规则、文件路径或检查代号。规定只用来画这一站，不要写给访客看。',
    '程序验收链接（不通过会打回重画）：列表页/详情页面包屑「首页」必须 <a href="index.html">（或与顶栏一致的首页文件名），禁止 #。详情页面包屑中间一级必须是所属列表名，<a href="…"> 与顶栏该栏目 .html 一致（如客户案例→cases.html）。列表卡片、查看详情必须链到 panel 里同名详情页的 .html，禁止 # 或页内脚本冒充详情。顶栏栏目切换也用 .html，与导航一致。首页上的产品、方案、案例卡片链到对应详情页，不链到列表页；名称、简介、图片与列表中同一条、详情页正文一致，三处不能各写一套。没有详情页的单页栏目，首页入口链到该页本身。',
    `需求经理交来的 panel：${JSON.stringify(designerPanel(panel))}`
  ]
    .filter(Boolean)
    .join('\n\n')
}

async function fetchProtoDesignerBatch(
  cred: { url: string; model: string; apiKey: string },
  panel: NeedPanelState,
  batchPages: PanelPage[],
  batchIndex: number,
  totalBatches: number,
  retryHint = ''
): Promise<string> {
  const names = batchPages.map((p) => p.name).join('、')
  const user = simpleHomeOnly()
    ? '只生成首页。给出完整 HTML，不要 emoji。'
    : totalBatches <= 1
      ? '按已确认的需求交付全部页面的 JSON。'
      : batchPages[0]?.name === '首页'
        ? `第 ${batchIndex + 1}/${totalBatches} 批。写「首页」完整页面：从 <!DOCTYPE html> 写到 </html>，带顶栏 header、正文和页脚 footer。这套顶栏、页脚和样式会原样复制到其他所有页。JSON 里写页名、英文 file 和 images，整页放在 \`\`\`html 里。${retryHint}`
        : `第 ${batchIndex + 1}/${totalBatches} 批。只写「${names}」的正文。JSON 里写页名、英文 file 和 images，正文放在 \`\`\`html 里，开头用 <style> 写全本页新用的 class 的样式，不要写顶栏和页脚。${retryHint}`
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
          { role: 'system', content: protoSystemPrompt(panel) },
          { role: 'user', content: user }
        ],
        { think: false, cap: 'official', maxCompletionTokens: PROTO_COMPLETION_TOKENS }
      )
    )
  })
  const body = (await usageJson(res, 'design')) as {
    error?: { message?: string }
    choices?: { finish_reason?: string; message?: { content?: string } }[]
  }
  if (!res.ok) throw new Error(body.error?.message || `原型设计师接口返回 ${res.status}`)
  if (body.choices?.[0]?.finish_reason === 'length') {
    console.warn('[proto] 设计师输出仍被接口截断', names)
  }
  return body.choices?.[0]?.message?.content?.trim() || ''
}

function logBreadcrumbAudit(pages: PrototypePageRecord[], panel: NeedPanelState): void {
  for (const row of auditPrototypeLinks(pages, panel.pages)) {
    console.warn('[proto] 链接检查', row.name, row.reasons.join('；'))
  }
  const left = pages
    .map((row) => ({ name: row.name, reasons: gateOf(row, panel.pages.find((p) => p.name === row.name), panel, pages) }))
    .filter((row) => row.reasons.length)
  if (!left.length) return
  const text = [
    '这几页还有地方没过检查，页面先留着。可以在预览里选中那一块让我改，改好再确认原型：',
    ...left.map((row) => `- 「${row.name}」：${row.reasons.slice(0, 4).join('；')}`)
  ].join('\n')
  const message: ChatMsg = { id: nextMessageId(readMessages('proto')), role: 'ai', text }
  appendMessages('proto', [message])
  getMainWindow()?.webContents.send('jz:build:chatPush', { phase: 'proto' as const, message })
}

type Cred = { url: string; model: string; apiKey: string }

function errText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function withPage(routes: PrototypePageRecord[], page: PrototypePageRecord): PrototypePageRecord[] {
  return [...routes.filter((row) => row.name !== page.name), page]
}

function specOf(page: PrototypePageRecord, spec: PanelPage | undefined): PanelPage {
  return spec || { name: page.name, brief: '', kind: '' }
}

function gateOf(page: PrototypePageRecord, spec: PanelPage | undefined, panel: NeedPanelState, routes: PrototypePageRecord[]): string[] {
  return prototypeLinkGateReasons(page.html, specOf(page, spec), panel.pages, withPage(routes, page))
}

function pageStems(page: PrototypePageRecord, routes: PrototypePageRecord[]): string[] {
  const files = [...navFileByName(withPage(routes, page)).values()]
    .map((file) => (file.split('/').pop() || '').toLowerCase().replace(/\.html$/, ''))
    .filter((file) => file && file !== 'index')
  return [...new Set(files)]
}

/** 程序能改的直接改：首页第一块 hero、重名、漏写 data-item、面包屑链接、详情页文件名、卡片链接、中文页名链接、搜索框提交、页脚备案号。 */
function tidyPage(page: PrototypePageRecord, spec: PanelPage | undefined, panel: NeedPanelState, routes: PrototypePageRecord[]): PrototypePageRecord {
  let html = fillItems(fixBlockNames(page.html, page.name))
  html = fixBreadcrumbLinks(html, specOf(page, spec), panel.pages, withPage(routes, { ...page, html }))
  const file = detailFiles(panel.pages, withPage(routes, page)).get(page.name) || page.file
  html = fixCardLinks(html, specOf(page, spec), panel.pages, withPage(routes, { ...page, html, file }))
  html = fixDeadLinks(html, panel.pages, withPage(routes, { ...page, html, file }))
  html = fixSearchForms(html, panel.pages, withPage(routes, { ...page, html, file }))
  html = fixSearchNav(html, panel.pages, withPage(routes, { ...page, html, file }))
  html = fixBeian(html, beianText(JSON.stringify(panel)))
  html = fixFloat(html, wechatKit(panel, wechatQrSrc(panel)))
  html = fixHeaderRefs(html, withPage(routes, { ...page, html, file }), file || page.file || '')
  const next = { ...page, html, ...(file ? { file } : {}) }
  return normalizePageLinks(withPage(routes, next)).find((row) => row.name === page.name) || next
}

async function askDesigner(cred: Cred, system: string, user: string): Promise<string> {
  const res = await fetch(cred.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cred.apiKey}`,
      'Content-Type': 'application/json'
    },
    signal: AbortSignal.timeout(PROTO_FETCH_MS),
    body: JSON.stringify(
      chatBody(cred.url, cred.model, [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ], { think: false, cap: 'official', maxCompletionTokens: PROTO_COMPLETION_TOKENS })
    )
  })
  const body = (await usageJson(res, 'design')) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } }
  if (!res.ok) throw new Error(body.error?.message || `原型设计师接口返回 ${res.status}`)
  return body.choices?.[0]?.message?.content || ''
}

/** 只问没写或写错的板块叫什么，程序填回去，页面其他地方不动。 */
async function askBlockNames(cred: Cred, pageName: string, html: string): Promise<string> {
  const want = blocksToName(html, pageName)
  if (!want.length) return html
  const spans = blockSpans(html)
  const used = spans.map((row) => row.name).filter((name) => BLOCK_NAME.test(name))
  const list = want.map((i) => `${i}：${spans[i]?.text || '（没有文字）'}`).join('\n')
  const raw = await askDesigner(
    cred,
    '只输出 JSON，不要解释。',
    `「${pageName}」下面这几块要起英文板块名（data-block），按这一块的内容起，只用小写字母、数字和连字符。${used.length ? `已经用了：${used.join('、')}，不要重复。` : ''}返回 JSON 对象，键是序号，值是名字，例如 {"2":"history"}。\n${list}`
  )
  let obj: Record<string, unknown> = {}
  try {
    obj = JSON.parse(raw.match(/\{[\s\S]*\}/)?.[0] || '{}') as Record<string, unknown>
  } catch {
    obj = {}
  }
  const given = new Map<number, string>()
  for (const i of want) {
    const name = String(obj[String(i)] ?? '').trim().toLowerCase()
    if (BLOCK_NAME.test(name)) given.set(i, name)
  }
  console.log('[proto] 只补板块名', pageName, [...given].map(([i, name]) => `${i}=${name}`).join('、') || '模型没给')
  return given.size ? fixBlockNames(html, pageName, given) : html
}

async function rewritePart(cred: Cred, pageName: string, part: string, reasons: string[], extra: string): Promise<string> {
  const tag = part.match(/^<([a-zA-Z][\w:-]*)/)?.[1]?.toLowerCase() || 'section'
  const packed = packPart(part)
  const raw = await askDesigner(
    cred,
    `只输出这一块 HTML，最外层是 <${tag}>。注释和 jz-keep-数字 这类占位照原样留在原处。不要整页，不要 header，不要 footer，不要解释。原有的 class、文字、data-block、data-item、data-column、data-site 照原样保留，只改下面说的问题。`,
    `「${pageName}」里这一块没过检查：${reasons.join('；')}。${extra}只改这一块，页面其他部分不动。\n\n${packed.text}`
  )
  const out = outerTag(raw, tag)
  return out ? unpackPart(out, packed.keep) : ''
}

/** 条目最多的那一块，通常是列表 */
function pileSpan(html: string): { start: number; end: number; name: string } | undefined {
  const items = (span: { start: number; end: number }) => (html.slice(span.start, span.end).match(/\sdata-item\b/g) || []).length
  return blockSpans(html)
    .filter((span) => span.end > span.start)
    .sort((a, b) => items(b) - items(a) || b.end - b.start - (a.end - a.start))[0]
}

const SEARCH_PAGE_EXTRA =
  '这一页是搜索结果页：这一块最上面放搜索框（<form action="search.html" method="get">，输入框 name="q"），下面是至少 3 条示例结果（每条标 data-item，写标题、所属栏目、摘要），再放分页和没有结果时的提示（例如「没有找到相关内容」）。这一块最后写一段 <script>：用 URLSearchParams 读 location.search 里的 q 填回搜索框，按关键词筛示例结果，一条都没有时显示提示。'

/** 出错的块交回去只重写这一块，嵌回原页；重写后更差就保留原块。 */
async function fixParts(cred: Cred, panel: NeedPanelState, page: PrototypePageRecord, spec: PanelPage | undefined, routes: PrototypePageRecord[]): Promise<string> {
  const html = page.html
  const all = withPage(routes, page)
  const row = specOf(page, spec)
  const spans = blockSpans(html)
  const fixes: { start: number; end: number; reasons: string[]; extra: string[] }[] = []
  const add = (start: number, end: number, reason: string, extra = '') => {
    if (start < 0 || end <= start) return
    const hit = fixes.find((fix) => (fix.start <= start && end <= fix.end) || (start <= fix.start && fix.end <= end))
    if (hit) {
      hit.start = Math.min(hit.start, start)
      hit.end = Math.max(hit.end, end)
      hit.reasons.push(reason)
      if (extra && !hit.extra.includes(extra)) hit.extra.push(extra)
      return
    }
    fixes.push({ start, end, reasons: [reason], extra: extra ? [extra] : [] })
  }
  const files = pageStems(page, routes)
  for (const issue of markIssuesByBlock(html, files)) {
    const span = spans[issue.index]
    if (span) for (const reason of issue.reasons) add(span.start, span.end, reason, files.length ? `栏目文件名只能用：${files.join('、')}。` : '')
  }
  const crumb = breadcrumbGateReasons(html, row, panel.pages, all)
  if (crumb.length) {
    const nav = crumbSpan(html)
    const at = nav || spans[0]
    const extra = nav ? '面包屑首页链 index.html；详情页中间一级链所属列表页的 .html。' : '在这一块最上面加面包屑 <nav class="breadcrumb">，首页链 index.html。'
    if (at) for (const reason of crumb) add(at.start, at.end, reason, extra)
  }
  const list = listDetailLinkReasons(html, row, panel.pages, all)
  if (list.length) {
    const items = (span: { start: number; end: number }) => (html.slice(span.start, span.end).match(/\sdata-item\b/g) || []).length
    const target = spans.filter((span) => span.end > span.start).sort((a, b) => items(b) - items(a) || b.end - b.start - (a.end - a.start))[0]
    const detail = routes.find((item) => item.name !== page.name && item.name.startsWith(page.name) && /详情/.test(item.name))?.file
    const extra = detail ? `列表卡片链到 ${detail}。` : '列表卡片链到这一栏目的详情页（英文文件名 .html），不要用 #。'
    if (target) for (const reason of list) add(target.start, target.end, reason, extra)
  }
  const pageFiles = [...knownPageFiles(panel.pages, all)].join('、')
  for (const span of spans) {
    if (span.end <= span.start) continue
    const part = html.slice(span.start, span.end)
    for (const reason of englishFileReasons(part)) add(span.start, span.end, reason, '站内链接用导航里的英文文件名。')
    for (const reason of deadLinkReasons(part, panel.pages, all)) add(span.start, span.end, reason, `站内链接只能用这些页面：${pageFiles}。`)
  }
  for (const row of emojiByBlock(html)) add(row.start, row.end, row.reason, '图标全部改成 inline SVG，文字里也不要用 emoji。')
  const lookup = page.name === '首页' ? [] : searchPageReasons(html, page.name, panel.pages, all)
  const pile = lookup.length ? pileSpan(html) : undefined
  if (pile) for (const reason of lookup) add(pile.start, pile.end, reason, SEARCH_PAGE_EXTRA)
  let out = html
  for (const fix of fixes.sort((a, b) => b.start - a.start)) {
    const part = out.slice(fix.start, fix.end)
    if (packPart(part).text.length > 12_000) {
      console.warn('[proto] 这一块太长，不单独重写', page.name, fix.reasons.join('；'))
      continue
    }
    let next = ''
    try {
      next = await rewritePart(cred, page.name, part, fix.reasons, fix.extra.join(''))
    } catch (error) {
      console.warn('[proto] 这一块重写失败', page.name, errText(error))
    }
    if (!next || next === part) continue
    const merged = out.slice(0, fix.start) + next + out.slice(fix.end)
    const before = gateOf({ ...page, html: fillItems(out) }, spec, panel, routes).length
    const after = gateOf({ ...page, html: fillItems(merged) }, spec, panel, routes).length
    if (blockSpans(merged).length !== blockSpans(out).length || after > before) {
      console.warn('[proto] 重写后更差，保留原块', page.name, fix.reasons.join('；'))
      continue
    }
    console.log('[proto] 只改了这一块', page.name, fix.reasons.join('；'))
    out = merged
  }
  return out
}

/** 一页没过检查：程序能改的先改，再只改出错的块，最多两轮；还没过页面也留下。 */
async function repairPage(cred: Cred, panel: NeedPanelState, row: PrototypePageRecord, spec: PanelPage | undefined, routes: PrototypePageRecord[]): Promise<PrototypePageRecord> {
  let page = tidyPage(row, spec, panel, routes)
  for (let round = 0; round < 2; round += 1) {
    const reasons = gateOf(page, spec, panel, routes)
    if (!reasons.length) return page
    console.warn(`[proto] 「${page.name}」没过，只改出错的地方 ${round + 1}/2：${reasons.join('；')}`)
    let html = page.html
    try {
      html = await askBlockNames(cred, page.name, html)
    } catch (error) {
      console.warn('[proto] 起板块名失败', page.name, errText(error))
    }
    html = await fixParts(cred, panel, { ...page, html }, spec, routes)
    page = tidyPage({ ...page, html }, spec, panel, routes)
  }
  const left = gateOf(page, spec, panel, routes)
  if (left.length) console.warn(`[proto] 「${page.name}」修完还有没过的，页面先留下：${left.join('；')}`)
  return page
}

function firstSection(raw: string): string {
  return outerTag(raw, 'section')
}

function outerTag(raw: string, tag: string): string {
  const fenced = raw.match(/```html\s*([\s\S]*?)```/i)?.[1] || raw
  const open = fenced.search(new RegExp(`<${tag}\\b`, 'i'))
  if (open < 0) return ''
  const slice = fenced.slice(open)
  let depth = 0
  const tagRe = new RegExp(`<\\/?${tag}\\b[^>]*>`, 'gi')
  let hit: RegExpExecArray | null
  while ((hit = tagRe.exec(slice))) {
    if (hit[0].startsWith('</')) depth -= 1
    else depth += 1
    if (depth === 0) return slice.slice(0, hit.index + hit[0].length)
  }
  return ''
}

async function rewriteOneHomeBlock(
  cred: { url: string; model: string; apiKey: string },
  title: string,
  block: string
): Promise<string> {
  const res = await fetch(cred.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cred.apiKey}`,
      'Content-Type': 'application/json'
    },
    signal: AbortSignal.timeout(PROTO_FETCH_MS),
    body: JSON.stringify(
      chatBody(cred.url, cred.model, [
        {
          role: 'system',
          content: '只输出一块 HTML，从 <section> 到 </section>。不要整页，不要 header，不要 footer，不要解释。原有的 data-block、data-item、data-column、data-site 标记照原样保留，新增的同类条目也加 data-item。'
        },
        {
          role: 'user',
          content: `只重写「${title}」这一块，页面其他部分不要动。这一块并列条目太多，收成能切换的一段：看得出当前项，超出的裁住，面板里还有自己的排版。\n\n${block.slice(0, 6000)}`
        }
      ], { think: false, cap: 'official', maxCompletionTokens: PROTO_COMPLETION_TOKENS })
    )
  })
  const body = (await usageJson(res, 'design')) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } }
  if (!res.ok) throw new Error(body.error?.message || `重写板块接口返回 ${res.status}`)
  return firstSection(body.choices?.[0]?.message?.content || '')
}

/** 首页已收下。摊成长串的块单独重写后嵌回原页。 */
async function rewriteHomePiles(
  cred: { url: string; model: string; apiKey: string },
  pages: PrototypePageRecord[]
): Promise<PrototypePageRecord[]> {
  const home = pages.find((row) => row.name === '首页' && row.html.includes('<section'))
  if (!home) return pages
  let html = home.html
  for (let round = 0; round < 3; round += 1) {
    const hits = homepagePileSections(html, '首页')
    if (!hits.length) break
    const hit = hits[0]
    console.log('[proto] 只重写首页这一块', hit.title)
    let next = ''
    try {
      next = await rewriteOneHomeBlock(cred, hit.title, hit.html)
    } catch (error) {
      console.warn('[proto] 这一块重写失败', hit.title, error instanceof Error ? error.message : error)
      break
    }
    if (!next || next === hit.html || !html.includes(hit.html)) break
    const merged = fillItems(html.replace(hit.html, next))
    if (markProblems(merged, '首页').length > markProblems(html, '首页').length) {
      console.warn('[proto] 重写后标记丢了，保留原块', hit.title)
      break
    }
    html = merged
  }
  if (html === home.html) return pages
  return pages.map((row) => (row.name === '首页' ? { ...row, html } : row))
}

function mergeProtoPages(
  existing: PrototypePageRecord[],
  incoming: PrototypePageRecord[],
  panel: NeedPanelState
): PrototypePageRecord[] {
  const map = new Map(existing.map((p) => [p.name, p]))
  for (const page of incoming) {
    if (!page.name || !page.html.includes('<')) continue
    const html = fillItems(isDeliverablePrototypeHtml(page.html) ? page.html : closePage(page.html))
    if (!isDeliverablePrototypeHtml(html)) {
      console.warn('[proto] 跳过不完整页面', page.name)
      continue
    }
    const spec = panel.pages.find((item) => item.name === page.name)
    const routePages = [...map.values(), { name: page.name, html }]
    const crumb = prototypeLinkGateReasons(html, spec || { name: page.name, brief: '', kind: '' }, panel.pages, routePages)
    if (crumb.length) console.warn('[proto] 还有没过的，页面先留下', page.name, crumb.join('；'))
    const file = englishPageFile(page.file || '', page.name)
    if (page.name !== '首页' && !file) {
      console.warn('[proto] 跳过，没有英文文件名', page.name)
      continue
    }
    map.set(page.name, { name: page.name, html, ...(file ? { file } : {}) })
  }
  return [...map.values()]
}

function markSummary(html: string): string {
  const count = new Map<string, number>()
  for (const m of html.matchAll(/\s(data-[a-z][a-z0-9-]*)(?:=["']([^"']*)["'])?/gi)) {
    if (m[1] === 'data-jz-edit-id') continue
    const key = ['data-block', 'data-column', 'data-site'].includes(m[1]) ? `${m[1]}=${m[2] ?? ''}` : m[1]
    count.set(key, (count.get(key) || 0) + 1)
  }
  return [...count].map(([k, n]) => (n > 1 ? `${k}×${n}` : k)).join(' ') || '没有 data 标记'
}

function incompleteWhy(html: string): string {
  const doc = html.trim()
  const why: string[] = []
  if (doc.length < 200) why.push(`只有 ${doc.length} 字`)
  if (!/<!DOCTYPE/i.test(doc) && !/<html[\s>]/i.test(doc)) why.push('没有 DOCTYPE/html')
  if (!/<body[\s>]/i.test(doc)) why.push('没有 body')
  if (!/<\/html>/i.test(doc)) why.push('没有 </html>')
  const open = (doc.match(/<style[\s>]/gi) || []).length
  const close = (doc.match(/<\/style>/gi) || []).length
  if (open !== close) why.push(`style 开 ${open} 闭 ${close}`)
  if (!hasSiteHeader(doc)) why.push('没有顶栏')
  if (!hasSiteFooter(doc)) why.push('没有页脚')
  return `${why.join('、') || '原因不明'}（共 ${doc.length} 字，结尾：${doc.slice(-80).replace(/\s+/g, ' ')}）`
}

/** 每次模型原始回答都存一份，查问题时看原文 */
function logProtoReply(label: string, attempt: number, content: string): void {
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const name = label.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 40)
    writeVaultText(accountFile(`proto-replies/${stamp}-${name}-${attempt + 1}.txt`), content)
  } catch (error) {
    console.warn('[proto] 原始回答没存下', label, errText(error))
  }
}

/** 页面用到的 class 有一批没样式：不重画页面，只让模型按主题补这一页的 CSS */
async function ensurePageCss(cred: Cred, panel: NeedPanelState, page: PrototypePageRecord, spec: PanelPage | undefined, theme: string): Promise<PrototypePageRecord> {
  let html = page.html
  for (let round = 0; round < 2; round += 1) {
    const missing = cssGap(html)
    if (!missing.length) return html === page.html ? page : { ...page, html }
    console.warn(`[proto] 「${page.name}」有 ${missing.length} 个 class 没样式，只补 CSS ${round + 1}/2：${missing.slice(0, 12).join('、')}`)
    const body = (html.match(/<body\b[^>]*>([\s\S]*)<\/body>/i)?.[1] || html).replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    const system = '你给一个网站原型页面补 CSS。只输出 CSS，不要解释，不要 markdown 以外的文字，不改 HTML。'
    const user = [
      '首页样式（全站主题，只能用这里 :root 已有的变量）：',
      theme,
      `这一页的需求：${JSON.stringify(spec || { name: page.name })}`,
      `站点配色：${JSON.stringify(panel.colors || {})}`,
      '这一页的正文 HTML：',
      body,
      `下面这些 class 还没有样式，只给它们写 CSS：${missing.join('、')}`,
      '要求：版块怎么排按需求和 HTML 结构来；颜色、圆角、阴影只用 var(--primary) 这类已有变量，不重新定义 :root；不写 html、body、header、nav、footer 和首页已有 class 的样式；写上 @media (max-width:1024px) 和 @media (max-width:720px) 的响应式。'
    ].join('\n\n')
    try {
      const raw = await askDesigner(cred, system, user)
      logProtoReply(`${page.file || page.name}-css`, round, raw)
      const css = cleanPatchCss(raw)
      if (css) html = appendPageStyle(html, css)
    } catch (error) {
      console.warn('[proto] 补 CSS 失败', page.name, errText(error))
      break
    }
  }
  const left = cssGap(html)
  if (left.length) console.warn(`[proto] 「${page.name}」补完还有 ${left.length} 个 class 没样式，页面先留下：${left.slice(0, 12).join('、')}`)
  return html === page.html ? page : { ...page, html }
}

const NARROW_STEPS: { width: number; media: string; rounds: number }[] = [
  { width: 375, media: '@media (max-width:720px)', rounds: 2 },
  { width: 768, media: '@media (max-width:1024px)', rounds: 1 },
  { width: 1024, media: '@media (max-width:1280px)', rounds: 1 }
]

/** 按 375、768、1024 宽打开这一页，整页比屏幕宽就只补这一档的 CSS；补了没变窄就不用 */
async function ensureNarrow(cred: Cred, page: PrototypePageRecord, theme: string): Promise<PrototypePageRecord> {
  let html = page.html
  for (const step of NARROW_STEPS) {
    let hit = await overflowAt(html, step.width)
    for (let round = 0; round < step.rounds && hit; round += 1) {
      const wide = hit
      console.warn(`[proto] 「${page.name}」${step.width} 宽整页横向溢出，页面宽 ${wide.width}px，只补 CSS ${round + 1}/${step.rounds}：${wide.culprits.map((c) => c.sel).join('、')}`)
      const user = [
        '首页样式（全站主题，只能用这里 :root 已有的变量）：',
        theme,
        `这一页在 ${step.width}px 宽的屏幕上比屏幕宽，整页宽到了 ${wide.width}px，会左右滚动。撑出屏幕的元素：`,
        wide.culprits.map((c) => `${c.sel}（板块 ${c.block || '无'}，右边到 ${c.right}px，width ${c.width}，min-width ${c.minWidth}）：${c.html}`).join('\n'),
        `只写修正用的 CSS，全部放进 ${step.media} { } 里：让这些元素不超过屏幕宽，可以减少列数、换行、max-width:100%、去掉 min-width，表格可以给外层加 overflow-x:auto。不重新定义 :root，不写 html、body 的样式。`
      ].join('\n\n')
      try {
        const raw = await askDesigner(cred, '你给一个网站原型页面补响应式 CSS。只输出 CSS，不要解释，不改 HTML。', user)
        logProtoReply(`${page.file || page.name}-narrow-${step.width}`, round, raw)
        const css = cleanPatchCss(raw)
        if (!css) break
        const next = appendPageStyle(html, css)
        const after = await overflowAt(next, step.width)
        if (after && after.width >= wide.width) {
          console.warn(`[proto] 补的 ${step.width} 宽 CSS 没让页面变窄，不用`, page.name)
          continue
        }
        html = next
        hit = after
      } catch (error) {
        console.warn('[proto] 补响应式 CSS 失败', page.name, errText(error))
        break
      }
    }
    if (hit) console.warn(`[proto] 「${page.name}」${step.width} 宽还是横向溢出，页面先留下：${hit.culprits.map((c) => c.sel).join('、')}`)
  }
  return html === page.html ? page : { ...page, html }
}

/** 内容很矮、上下留白很大的板块（筛选条、标签条单独成块），程序直接收紧留白，不调 AI */
async function ensureSparse(page: PrototypePageRecord): Promise<PrototypePageRecord> {
  const hits = await sparseSections(page.html)
  if (!hits.length) return page
  console.warn(`[proto] 「${page.name}」板块留白过大，程序收紧：${hits.map((hit) => `${hit.block || hit.sel}（${hit.width} 宽 高 ${hit.height}px，内容 ${hit.content}px）`).join('、')}`)
  return { ...page, html: appendPageStyle(page.html, tightenSparseCss(hits)) }
}

/** 375 宽顶栏只留左边商标、右边菜单按钮，多出来的按钮、链接、搜索框程序直接在窄屏藏掉 */
async function ensureMobileHeader(page: PrototypePageRecord): Promise<PrototypePageRecord> {
  const head = await mobileHeaderAt375(page.html)
  if (!head) return page
  if (!head.brand || !head.menu) console.warn(`[proto] 「${page.name}」375 宽顶栏${head.brand ? '' : '没有商标'}${head.menu ? '' : '没有菜单按钮'}`)
  if (!head.extras.length) return page
  console.warn(`[proto] 「${page.name}」375 宽顶栏多了：${head.extras.map((row) => row.text).join('、')}，程序在窄屏藏掉`)
  const html = appendPageStyle(page.html, hideOnNarrowCss(head.extras.map((row) => row.sel)))
  const left = (await mobileHeaderAt375(html))?.extras || []
  if (left.length) console.warn(`[proto] 「${page.name}」375 宽顶栏还有：${left.map((row) => row.text).join('、')}，页面先留下`)
  return { ...page, html }
}

function fitText(rows: HeaderFit[]): string {
  return rows.map((row) => `${row.width}px ${row.wrapped.length ? `折行：${row.wrapped.join('、')}` : ''}${row.overflow ? ' 挤出屏幕' : ''}`.trim()).join('；')
}

/** 720 到 1280 宽顶栏导航只占一行、不挤出屏幕，不行就程序补 CSS */
async function ensureHeaderFit(page: PrototypePageRecord): Promise<PrototypePageRecord> {
  const fit = await fitHeader(page.html)
  if (!fit || !fit.before.length) return page
  console.warn(`[proto] 「${page.name}」中等宽度顶栏挤了：${fitText(fit.before)}，程序处理：${fit.steps.join('、')}`)
  if (fit.after.length) console.warn(`[proto] 「${page.name}」顶栏还是挤：${fitText(fit.after)}，页面先留下`)
  return fit.html === page.html ? page : { ...page, html: fit.html }
}

type WishMiss = { item: string; kind: 'must' | 'mustNot'; block: string; why: string }

const wishLeft = new Map<string, WishMiss[]>()
function traceWish(line: string): void {
  console.warn('[proto] 要与不要', line)
}

function plainText(part: string): string {
  return part
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function wishPageText(html: string): string {
  return [
    `[header] ${plainText(html.match(/<header[\s>][\s\S]*?<\/header>/i)?.[0] || '').slice(0, 800)}`,
    ...blockSpans(html)
      .filter((span) => span.end > span.start)
      .map((span) => `[${span.name || '未命名'}] ${plainText(html.slice(span.start, span.end)).slice(0, 1500)}`),
    `[footer] ${plainText(html.match(/<footer[\s>][\s\S]*?<\/footer>/i)?.[0] || '').slice(0, 800)}`
  ]
    .join('\n')
    .slice(0, 12_000)
}

async function askWishes(cred: Cred, panel: NeedPanelState, page: PrototypePageRecord, spec: PanelPage | undefined): Promise<WishMiss[]> {
  const must = panel.must || []
  const not = panel.mustNot || []
  const raw = await askDesigner(
    cred,
    '你是网站原型验收员。只输出 JSON 数组，不要解释。',
    [
      `页面「${page.name}」${spec?.kind ? `（${spec.kind}）` : ''}。本页说明：${spec?.brief || '无'}`,
      `下面是这一页每一块的文字，方括号里是板块名：\n${wishPageText(page.html)}`,
      must.length ? `用户明确要的：${must.join('；')}` : '',
      not.length ? `用户明确不要的：${not.join('；')}` : '',
      '逐条检查。不要的：这一页任何一块出现了就算没做到，block 写出现在哪一块。要的：按本页说明本来就该放在这一页、却没画的才算没做到，block 写应该补在哪一块；跟这一页无关的不算没做到。',
      formWishes(must).length
        ? `其中「${formWishes(must).join('」「')}」是表单类的：这一页该有的，必须有真的表单，有输入框和提交按钮；只有一个按钮、或者链接跳到别处，算没做到。`
        : '',
      '只列没做到的，例如 [{"item":"产品价格","kind":"mustNot","block":"pricing","why":"列了三档套餐价格"}]。全做到了返回 []。item 照抄上面条目的原文。'
    ]
      .filter(Boolean)
      .join('\n\n')
  )
  let list: unknown = []
  try {
    list = JSON.parse(raw.match(/\[[\s\S]*\]/)?.[0] || '[]')
  } catch {
    list = []
  }
  if (!Array.isArray(list)) return []
  return list.flatMap((row): WishMiss[] => {
    const r = (row || {}) as Record<string, unknown>
    const item = String(r.item || '').trim()
    const kind = r.kind === 'must' || r.kind === 'mustNot' ? r.kind : null
    if (!kind || !(kind === 'must' ? must : not).includes(item)) return []
    return [{ item, kind, block: String(r.block || '').trim(), why: String(r.why || '').trim() }]
  })
}

function wishReason(row: WishMiss): string {
  return row.kind === 'mustNot' ? `用户明确不要「${row.item}」，这一块里有：${row.why}` : `用户明确要「${row.item}」，这一块里没有：${row.why}`
}

/** 需求里明确要的、不要的：画完让验收员逐条对，没做到只重写那一块，最多两轮；顶栏页脚全站共用，只报告不改 */
async function ensureWishes(
  cred: Cred,
  panel: NeedPanelState,
  page: PrototypePageRecord,
  spec: PanelPage | undefined,
  routes: PrototypePageRecord[]
): Promise<PrototypePageRecord> {
  if (!(panel.must || []).length && !(panel.mustNot || []).length) {
    wishLeft.delete(page.name)
    return page
  }
  const ask = (html: string) =>
    askWishes(cred, panel, { ...page, html }, spec).catch((error) => {
      console.warn('[proto] 要与不要检查失败', page.name, errText(error))
      return [] as WishMiss[]
    })
  let html = page.html
  let bad = await ask(html)
  for (let round = 0; round < 2 && bad.length; round += 1) {
    console.warn(`[proto] 「${page.name}」要与不要没过，只重写那一块 ${round + 1}/2：${bad.map(wishReason).join('；')}`)
    const spans = blockSpans(html)
    const groups = new Map<number, WishMiss[]>()
    for (const row of bad) {
      const at = spans.findIndex((span) => span.end > span.start && span.name === row.block)
      if (at >= 0) groups.set(at, [...(groups.get(at) || []), row])
    }
    if (!groups.size) {
      traceWish(`板块名对不上：${bad.map((row) => row.block || '未写').join('、')}；这页有 ${spans.map((s) => s.name).join('、')}`)
      break
    }
    let next = html
    for (const [at, rows] of [...groups].sort((a, b) => b[0] - a[0])) {
      const span = blockSpans(next)[at]
      if (!span || span.end <= span.start) continue
      const part = next.slice(span.start, span.end)
      if (packPart(part).text.length > 12_000) {
        traceWish(`${span.name} 太长（${part.length} 字），不重写`)
        continue
      }
      try {
        const out = await rewritePart(cred, page.name, part, rows.map(wishReason), '不要的内容整段去掉，不要另编一个来代替；要的内容按这一块原有的排版和样式补上。要的是留言、预约、报名这类，就在这一块里画一个真的表单：输入框和提交按钮，原有的按钮保留。')
        if (!out) traceWish(`${span.name} 重写交回来是空的，或者最外层标签不对`)
        else if (out === part) traceWish(`${span.name} 重写交回来跟原来一样`)
        else {
          traceWish(`${span.name} 重写了：${part.length} 字 → ${out.length} 字`)
          next = next.slice(0, span.start) + out + next.slice(span.end)
        }
      } catch (error) {
        traceWish(`${span.name} 重写出错：${errText(error)}`)
      }
    }
    if (next === html) break
    const worse =
      blockSpans(next).length !== blockSpans(html).length ||
      gateOf({ ...page, html: next }, spec, panel, routes).length > gateOf({ ...page, html }, spec, panel, routes).length
    if (worse) {
      traceWish(`重写后别的检查变差了，保留原块：${gateOf({ ...page, html: next }, spec, panel, routes).slice(0, 3).join('；')}`)
      break
    }
    html = next
    bad = await ask(html)
  }
  if (bad.length) wishLeft.set(page.name, bad)
  else wishLeft.delete(page.name)
  return html === page.html ? page : { ...page, html }
}

function reportWishLeft(pages: PrototypePageRecord[]): void {
  const forms = formWishes(readPanel().must || []).filter(() => !pages.some((page) => hasRealForm(page.html)))
  const rows = pages.flatMap((page) => {
    const left = (wishLeft.get(page.name) || []).filter((row) => !forms.includes(row.item))
    return left.length ? [`- 「${page.name}」：${left.map((row) => `${row.kind === 'must' ? '要' : '不要'}「${row.item}」${row.why ? `（${row.why}）` : ''}`).join('；')}`] : []
  })
  if (forms.length) rows.push(`- 全站：要「${forms.join('」「')}」，但没有一页画了真的表单（输入框加提交按钮）`)
  if (!rows.length) return
  const text = [
    '这几页还有你明确提的要求没做到，页面先留着。可以在预览里选中那一块让我改；出在顶栏、页脚的是全站共用的，要回需求里改栏目：',
    ...rows
  ].join('\n')
  const message: ChatMsg = { id: nextMessageId(readMessages('proto')), role: 'ai', text }
  appendMessages('proto', [message])
  getMainWindow()?.webContents.send('jz:build:chatPush', { phase: 'proto' as const, message })
}

/** brief 要筛选、排序、分页、标签的页：真打开点一下，没反应就只重写那一块，最多两轮；没变好保留原块 */
async function ensureInteractions(
  cred: Cred,
  panel: NeedPanelState,
  page: PrototypePageRecord,
  spec: PanelPage | undefined,
  routes: PrototypePageRecord[]
): Promise<PrototypePageRecord> {
  const ops = briefOps(spec?.brief || '')
  if (!ops.length) return page
  let html = page.html
  let bad = (await checkInteractions(html, ops)).filter((row) => !row.ok)
  for (let round = 0; round < 2 && bad.length; round += 1) {
    console.warn(`[proto] 「${page.name}」交互没过，只重写那一块 ${round + 1}/2：${bad.map((row) => row.why).join('；')}`)
    const spans = blockSpans(html)
    const groups = new Map<number, OpResult[]>()
    const pile = pileSpan(html)
    for (const row of bad) {
      let at = spans.findIndex((span) => span.end > span.start && span.name === row.block)
      if (at < 0 && pile) at = spans.findIndex((span) => span.start === pile.start)
      if (at < 0) continue
      groups.set(at, [...(groups.get(at) || []), row])
    }
    let next = html
    for (const [at, rows] of [...groups].sort((a, b) => b[0] - a[0])) {
      const span = blockSpans(next)[at]
      if (!span || span.end <= span.start) continue
      const part = next.slice(span.start, span.end)
      if (packPart(part).text.length > 12_000) {
        console.warn('[proto] 这一块太长，不单独重写', page.name, rows.map((row) => row.op).join('、'))
        continue
      }
      try {
        const out = await rewritePart(
          cred,
          page.name,
          part,
          rows.map((row) => row.why),
          `需求要：${rows.map((row) => row.op).join('、')}。条目照原样保留 data-item，在这一块最后写一段 <script>，不依赖页面别处的脚本，让这些控件点了真有反应：筛选按条目上的 data 属性显示、隐藏条目；排序改变条目顺序；分页每页只显示几条，点页码换一批并标出当前页；标签切换显示对应的内容。`
        )
        if (out && out !== part) next = next.slice(0, span.start) + out + next.slice(span.end)
      } catch (error) {
        console.warn('[proto] 这一块重写失败', page.name, errText(error))
      }
    }
    if (next === html) break
    const worse =
      blockSpans(next).length !== blockSpans(html).length ||
      gateOf({ ...page, html: next }, spec, panel, routes).length > gateOf({ ...page, html }, spec, panel, routes).length
    const after = worse ? bad : (await checkInteractions(next, ops)).filter((row) => !row.ok)
    if (worse || after.length >= bad.length) {
      console.warn('[proto] 重写后交互没变好，保留原块', page.name)
      continue
    }
    html = next
    bad = after
  }
  if (bad.length) console.warn(`[proto] 「${page.name}」交互还没过，页面先留下：${bad.map((row) => row.why).join('；')}`)
  return html === page.html ? page : { ...page, html }
}

function withChrome(batch: ProtoDesignBatch, chrome: SiteChrome | null): ProtoDesignBatch {
  if (!chrome) return batch
  return {
    images: batch.images,
    pages: batch.pages.map((page) => ({ ...page, html: composePage(page.html, chrome) }))
  }
}

async function fetchAndParseProtoBatch(
  cred: { url: string; model: string; apiKey: string },
  panel: NeedPanelState,
  batchPages: PanelPage[],
  batchIndex: number,
  totalBatches: number,
  chrome: SiteChrome | null = null,
  routePages: PrototypePageRecord[] = []
): Promise<ProtoDesignBatch> {
  const names = batchPages.map((p) => p.name)
  const done = new Map<string, PrototypePageRecord>()
  const images: ProtoDesignBatch['images'] = []
  let last: ProtoDesignBatch = { pages: [], images: [] }
  for (let attempt = 0; attempt < 3; attempt++) {
    const want = batchPages.filter((p) => !done.has(p.name))
    if (!want.length) break
    const retryHint =
      attempt === 0
        ? ''
        : want[0]?.name === '首页'
          ? ' 上一版首页没交全或被截断。请重交完整首页，从 <!DOCTYPE html> 写到 </html>，带顶栏 header 和页脚 footer，放在 ```html 里。'
          : ' 上一版正文没交全或被截断。请只重交这一页 main，放在 ```html 里，开头带本页的 <style>，不要写 header 和 footer。JSON 里写英文 file，例如 products.html。'
    const content = await fetchProtoDesignerBatch(cred, panel, want, batchIndex, totalBatches, retryHint)
    logProtoReply(want.map((p) => p.name).join('_'), attempt, content)
    const parsed = parseDesignBatch(content)
    if (want.length === 1 && parsed.pages.length === 1 && parsed.pages[0].html.includes('<')) {
      parsed.pages[0].name = want[0].name
      parsed.pages[0].file = englishPageFile(parsed.pages[0].file || '', want[0].name)
    }
    for (const p of parsed.pages) console.log('[proto] data 标记', p.name, markSummary(p.html))
    last = withChrome(parsed, chrome)
    images.push(...last.images)
    const missed: string[] = []
    for (const spec of want) {
      let row = last.pages.find((p) => p.name === spec.name)
      if (row && !isDeliverablePrototypeHtml(row.html)) {
        const closed = closePage(row.html)
        const html = chrome ? applySiteChrome(closed, chrome) : closed
        if (isDeliverablePrototypeHtml(html)) row = { ...row, html }
      }
      if (!row || !isDeliverablePrototypeHtml(row.html)) {
        missed.push(`${spec.name}：${row ? `页面不完整，${incompleteWhy(row.html)}` : `没交这一页（模型回了 ${content.length} 字）`}`)
        continue
      }
      const repaired = await repairPage(cred, panel, row, spec, routePages)
      const styled = await ensurePageCss(cred, panel, repaired, spec, chrome?.css || pageStyleText(repaired.html))
      const narrow = await ensureNarrow(cred, styled, chrome?.css || pageStyleText(styled.html))
      const slim = await ensureSparse(await ensureHeaderFit(await ensureMobileHeader(narrow)))
      const wished = await ensureWishes(cred, panel, slim, spec, routePages)
      const fixed = await ensureInteractions(cred, panel, wished, spec, routePages)
      if (spec.name !== '首页' && !englishPageFile(fixed.file || '')) {
        missed.push(`${spec.name}：没有英文文件名`)
        continue
      }
      done.set(spec.name, fixed)
    }
    if (missed.length) console.warn(`[proto] 第 ${attempt + 1}/3 次没交全，只重交这几页`, missed.join(' | '))
  }
  const rest = last.pages.filter((p) => !done.has(p.name) && names.includes(p.name))
  return { pages: [...done.values(), ...rest], images }
}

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

function inferImagePrompts(html: string, brand: string): { id: string; prompt: string }[] {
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
  const raw = await askDesigner(
    readChatCredential('design'),
    '你给生图模型改写图片描述。只输出改写后的一段描述，不要解释。',
    `这段图片描述被生图服务判为可能含敏感信息，拒绝生成。保留画面主题、构图和风格，把可能被误判的词（人名、品牌、地名、政治、军事、医疗、暴力、宗教等）换成中性说法：\n\n${prompt}`
  )
  return raw.replace(/^```\w*\s*|\s*```$/g, '').trim() || prompt
}

/** 生一张图，被判敏感时换个说法再试一次；生不出来返回空串 */
async function drawImage(image: { id: string; prompt: string }, index: number, total: number): Promise<string> {
  let prompt = image.prompt
  let reworded = false
  for (let attempt = 0; attempt < 2; attempt++) {
    const label = `${image.id}（第 ${index + 1}/${total} 张，第 ${attempt + 1}/2 次）`
    try {
      const generated = await generateChatImage(prompt, label)
      return `data:image/jpeg;base64,${generated.bytes.toString('base64')}`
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

function fallbackPage(panel: NeedPanelState): string {
  const primary = panel.colors.find((item) => item.label === '主色')?.color || '#1747FF'
  const blocks = panel.pages
    .map((page) => `<section><h2>${page.name}</h2><p>${page.brief || ''}</p></section>`)
    .join('')
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${panel.brand}</title>
<style>body{margin:0;font-family:sans-serif;color:#111}header,section,footer{padding:48px 8vw}header{background:${primary};color:#fff}h1{margin:0 0 12px}</style>
</head><body><header><h1>${panel.brand}</h1><p>${panel.slogan}</p></header>${blocks}<footer><p>${panel.brand}</p></footer></body></html>`
}

function attachChromeIfNeeded(pages: PrototypePageRecord[], chrome: SiteChrome | null): PrototypePageRecord[] {
  if (!chrome) return pages
  return pages.map((p) => {
    if (!isCompletePrototypeHtml(p.html) || isDeliverablePrototypeHtml(p.html)) return p
    return { ...p, html: applySiteChrome(p.html, chrome) }
  })
}

function homeChrome(pages: PrototypePageRecord[]): SiteChrome | null {
  const home = pages.find((p) => p.name === '首页')
  return home && isDeliverablePrototypeHtml(home.html) ? chromeFromPage(home.html) : null
}

function homeFirst<T extends { name: string }>(list: T[]): T[] {
  return [...list.filter((p) => p.name === '首页'), ...list.filter((p) => p.name !== '首页')]
}

/** 原型阶段不生图，页面留着 {{id}} 占位；确认原型后由 fillProtoImages 统一生图 */
async function finalizePrototypePages(
  pages: PrototypePageRecord[],
  _images: { id: string; prompt: string }[],
  panel: NeedPanelState
): Promise<PrototypePageRecord[]> {
  const filled = pages.filter((page) => isDeliverablePrototypeHtml(page.html))
  const linked = filled.map((page) => ({ ...page, html: fixHeaderRefs(page.html, filled, page.file || '') }))
  return linked.length ? linked : [{ name: '首页', html: fallbackPage(panel) }]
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

async function runSimpleHome(): Promise<{ panel: NeedPanelState; html: string }> {
  const panel = readPanel()
  const cred = readChatCredential('design')
  const home = panel.pages.find((page) => page.name === '首页') || { name: '首页', kind: '宣传页', brief: panel.slogan || '' }
  console.log('[proto] 简单规则，只生成首页')
  const parsed = await fetchAndParseProtoBatch(cred, panel, [home], 0, 1, null)
  const page = parsed.pages.find((item) => item.name === '首页' && isDeliverablePrototypeHtml(item.html)) || parsed.pages.find((item) => isDeliverablePrototypeHtml(item.html))
  const html = page?.html || ''
  if (html) {
    writePrototypePages([{ name: page?.name || '首页', html, file: 'index.html' }])
    writePrototypeHtml(html)
  }
  console.log('[proto] 简单首页', html ? '已写入' : '未通过', html.length)
  return { panel: readPanel(), html }
}

async function runProtoStart(): Promise<{ panel: NeedPanelState; html: string }> {
  if (simpleHomeOnly()) return runSimpleHome()
  const panel = readPanel()
  const cred = readChatCredential('design')
  let mergedPages: PrototypePageRecord[] = readPrototypePages().filter((page) =>
    isDeliverablePrototypeHtml(page.html)
  )
  const savedNames = new Set(mergedPages.map((page) => page.name))
  const batches = splitProtoBatches(homeFirst(panel.pages)).filter((batch) => !savedNames.has(batch[0]?.name || ''))
  const imageMap = new Map<string, { id: string; prompt: string }>()
  const chrome = { current: null as SiteChrome | null }
  const pageStates: ProtoPageWork[] = panel.pages.map((page) => ({
    name: page.name,
    state: savedNames.has(page.name) ? 'shown' : 'wait'
  }))
  const firstMissing = pageStates.find((item) => item.state === 'wait')
  if (firstMissing) firstMissing.state = 'writing'
  const imageStates: ProtoImageWork[] = []
  let coding = true
  const snapshot = (page?: { name: string; html: string }): ProtoWork => ({
    pages: pageStates.map((item) => ({ ...item })),
    images: imageStates.map((item) => ({ ...item })),
    coding,
    page
  })
  const push = (page?: { name: string; html: string }) => emitProtoWork(snapshot(page))

  function storePage(name: string, html: string): void {
    mergedPages = mergedPages.map((item) => (item.name === name ? { name, html } : item))
    writePrototypePages(mergedPages)
    publishPreview(mergedPages, panel)
    push({ name, html })
  }

  push()
  chrome.current = homeChrome(mergedPages)

  try {
    if (!panel.pages.length) throw new Error('panel.pages 为空')
    for (let i = 0; i < batches.length; i++) {
      const name = batches[i][0]?.name || ''
      const slot = pageStates.find((item) => item.name === name)
      if (name !== '首页' && !chrome.current) {
        console.warn('[proto] 首页还没画好，没有头尾可复制，先跳过', name)
        if (slot) slot.state = 'wait'
        continue
      }
      if (slot && slot.state !== 'shown') slot.state = 'writing'
      push()
      console.log(`[proto] 设计师批次 ${i + 1}/${batches.length}: ${batches[i].map((p) => p.name).join('、')}`)
      const parsed = await fetchAndParseProtoBatch(cred, panel, batches[i], i, batches.length, name === '首页' ? null : chrome.current, mergedPages)
      const fitted = attachChromeIfNeeded(parsed.pages, chrome.current)
      mergedPages = mergeProtoPages(mergedPages, fitted, panel)
      if (name === '首页') {
        mergedPages = await rewriteHomePiles(cred, mergedPages)
        chrome.current = homeChrome(mergedPages)
        console.log(chrome.current ? '[proto] 已从首页取出顶栏和页脚，其他页照抄' : '[proto] 首页没有可用的顶栏或页脚，其他页先不画')
      }
      for (const img of parsed.images) {
        if (img.id && img.prompt) imageMap.set(img.id, img)
      }
      rememberProtoImages(parsed.images)
      const ready = mergedPages.find(
        (item) => item.name === name && isDeliverablePrototypeHtml(item.html)
      )
      if (slot) slot.state = ready ? 'shown' : 'wait'
      writePrototypePages(mergedPages)
      publishPreview(mergedPages, panel)
      if (ready) {
        push(ready)
      } else push()
    }
  } catch (error) {
    console.error('[proto] 设计师批次失败，未完成的页会继续补', error instanceof Error ? error.message : error)
  }

  coding = false
  push()

  for (let round = 0; round < 4; round++) {
    const missing = homeFirst(panel.pages).filter(
      (page) => !mergedPages.some((row) => row.name === page.name && isDeliverablePrototypeHtml(row.html))
    )
    if (!missing.length) break
    console.log(`[proto] 未完成，继续工作 ${round + 1}/4`, missing.map((page) => page.name).join('、'))
    const had = mergedPages.filter((row) => isDeliverablePrototypeHtml(row.html)).length
    coding = true
    for (const page of missing) {
      const slot = pageStates.find((item) => item.name === page.name)
      if (page.name !== '首页' && !chrome.current) {
        console.warn('[proto] 首页还没画好，没有头尾可复制，先跳过', page.name)
        if (slot) slot.state = 'wait'
        continue
      }
      if (slot) slot.state = 'writing'
      push()
      const parsed = await fetchAndParseProtoBatch(cred, panel, [page], 0, panel.pages.length, page.name === '首页' ? null : chrome.current, mergedPages)
      const fitted = attachChromeIfNeeded(parsed.pages, chrome.current)
      mergedPages = mergeProtoPages(mergedPages, fitted, panel)
      if (page.name === '首页') {
        mergedPages = await rewriteHomePiles(cred, mergedPages)
        chrome.current = homeChrome(mergedPages)
      }
      for (const img of parsed.images) {
        if (img.id && img.prompt) imageMap.set(img.id, img)
      }
      rememberProtoImages(parsed.images)
      const ready = mergedPages.find(
        (item) => item.name === page.name && isDeliverablePrototypeHtml(item.html)
      )
      if (slot) slot.state = ready ? 'shown' : 'wait'
      writePrototypePages(mergedPages)
      publishPreview(mergedPages, panel)
      if (ready) {
        push(ready)
      } else push()
    }
    coding = false
    push()
    const gained = mergedPages.filter((row) => isDeliverablePrototypeHtml(row.html)).length
    if (gained <= had) break
  }
  const html = pickHomeHtml(mergedPages, panel)
  publishPreview(mergedPages, panel)
  logBreadcrumbAudit(mergedPages, panel)
  reportWishLeft(mergedPages)
  return { panel: readPanel(), html }
}

function publishPreview(pages: PrototypePageRecord[], panel: NeedPanelState): void {
  const html = pickHomeHtml(pages, panel)
  if (isDeliverablePrototypeHtml(html) && !html.includes('header,section,footer{padding:48px')) {
    writePrototypeHtml(html)
  }
}

async function repairMissingProtoPages(
  cred: { url: string; model: string; apiKey: string },
  panel: NeedPanelState,
  existing: PrototypePageRecord[]
): Promise<string> {
  const map = new Map(existing.map((p) => [p.name, p]))
  const need = panel.pages.filter((p) => {
    const row = map.get(p.name)
    return !row || !isDeliverablePrototypeHtml(row.html)
  })
  if (!need.length) return pickHomeHtml([...map.values()], panel)
  console.log('[proto] 自动补跑页面', need.map((p) => p.name).join('、'))
  let merged = [...map.values()]
  const imageMap = new Map<string, { id: string; prompt: string }>()
  const chrome = { current: null as SiteChrome | null }
  chrome.current = homeChrome(merged)
  const allBatches = splitProtoBatches(panel.pages)
  const batchIndexByName = new Map<string, number>()
  allBatches.forEach((batch, i) => batch.forEach((p) => batchIndexByName.set(p.name, i)))
  for (const page of homeFirst(need)) {
    if (page.name !== '首页' && !chrome.current) {
      console.warn('[proto] 首页还没画好，没有头尾可复制，先跳过', page.name)
      continue
    }
    const batch = [page]
    const idx = batchIndexByName.get(page.name) ?? 0
    const parsed = await fetchAndParseProtoBatch(cred, panel, batch, idx, allBatches.length, page.name === '首页' ? null : chrome.current, merged)
    const fitted = attachChromeIfNeeded(parsed.pages, chrome.current)
    merged = mergeProtoPages(merged, fitted, panel)
    if (page.name === '首页') {
      merged = await rewriteHomePiles(cred, merged)
      chrome.current = homeChrome(merged)
    }
    for (const img of parsed.images) {
      if (img.id && img.prompt) imageMap.set(img.id, img)
    }
    rememberProtoImages(parsed.images)
  }
  const finalized = await finalizePrototypePages(merged, [...imageMap.values()], panel)
  writePrototypePages(finalized)
  return pickHomeHtml(finalized, panel)
}
