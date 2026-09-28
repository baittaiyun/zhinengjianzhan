import { readAgentSkill } from '../agent/readSkill'
import { isAcceptedPrototypeHtml, isCompletePrototypeHtml, isDeliverablePrototypeHtml } from '../agent/protoHtmlValid'
import { applySiteChrome, composePage, fetchSiteChrome, type SiteChrome } from './protoChrome'
import { closePage } from '../agent/protoHtmlExtract'
import { parseDesignBatch, type ProtoDesignBatch } from '../agent/protoParse'
import { chatBody } from '../model/chatRequest'
import { readChatCredential } from '../model/ModelConfigService'
import { generateChatImage } from '../model/generateImage'
import { imageGenNote } from '../model/imageGenLog'
import { emitProtoWork, type ProtoImageWork, type ProtoPageWork, type ProtoWork } from './protoWork'
import {
  readPanel,
  readPrototypePages,
  writePrototypeHtml,
  writePrototypePages,
  type NeedPanelState,
  type PanelPage,
  type PrototypePageRecord
} from '../agent/buildSession'
import { auditPrototypeLinks, prototypeLinkGateReasons } from '../../../src/utils/protoLinkGate'

const PROTO_FETCH_MS = 600_000
const PROTO_COMPLETION_TOKENS = 32_768

let protoStart: Promise<{ panel: NeedPanelState; html: string }> | null = null

export function startProtoChat(): Promise<{ panel: NeedPanelState; html: string }> {
  if (!protoStart) {
    protoStart = runProtoStart().finally(() => {
      protoStart = null
    })
  }
  return protoStart
}

export async function repairProtoPages(): Promise<{ panel: NeedPanelState; html: string }> {
  const panel = readPanel()
  const cred = readChatCredential('design')
  const html = await repairMissingProtoPages(cred, panel, readPrototypePages())
  logBreadcrumbAudit(readPrototypePages(), panel)
  if (isAcceptedPrototypeHtml(html)) writePrototypeHtml(html)
  return { panel: readPanel(), html: isAcceptedPrototypeHtml(html) ? html : '' }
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
    readAgentSkill('global/skills/content-policy.md'),
    readAgentSkill('global/skills/proto.md'),
    readAgentSkill('global/skills/page-design.md'),
    '程序会先生成全站顶栏和页脚。你每次只交一页正文：先一个小 JSON（pages 仅 1 项，html 可留空；images 仅该页 {{id}}），紧接着用 ```html 围住正文。不要自己写 header、nav、footer，不要外链 site.css。',
    '程序验收链接（不通过会打回重画）：列表页/详情页面包屑「首页」必须 <a href="index.html">（或与顶栏一致的首页文件名），禁止 #。详情页面包屑中间一级必须是所属列表名，<a href="…"> 与顶栏该栏目 .html 一致（如客户案例→cases.html）。列表卡片、查看详情必须链到 panel 里同名详情页的 .html，禁止 # 或页内脚本冒充详情。顶栏栏目切换也用 .html，与导航一致。首页上的产品、方案、案例卡片链到对应详情页，不链到列表页；名称、简介、图片与列表中同一条、详情页正文一致，三处不能各写一套。没有详情页的单页栏目，首页入口链到该页本身。',
    `需求经理交来的 panel：${JSON.stringify(panel)}`
  ].join('\n\n')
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
      : `第 ${batchIndex + 1}/${totalBatches} 批。只写「${names}」的正文。JSON 里写页名和 images，正文放在 \`\`\`html 里，不要写顶栏和页脚。${retryHint}`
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
        { think: false, maxCompletionTokens: PROTO_COMPLETION_TOKENS }
      )
    )
  })
  const body = (await res.json().catch(() => ({}))) as {
    error?: { message?: string }
    choices?: { finish_reason?: string; message?: { content?: string } }[]
  }
  if (!res.ok) throw new Error(body.error?.message || `原型设计师接口返回 ${res.status}`)
  if (body.choices?.[0]?.finish_reason === 'length') {
    console.warn('[proto] 设计师输出仍被接口截断', names)
  }
  return body.choices?.[0]?.message?.content?.trim() || ''
}

function pageAccepted(html: string, page: PanelPage | undefined, panel: NeedPanelState, routes: PrototypePageRecord[]): boolean {
  if (!isDeliverablePrototypeHtml(html)) return false
  const spec = page || { name: '', brief: '', kind: '' }
  return prototypeLinkGateReasons(html, spec, panel.pages, routes).length === 0
}

function crumbHint(html: string, page: PanelPage | undefined, panel: NeedPanelState, routes: PrototypePageRecord[]): string {
  const reasons = prototypeLinkGateReasons(html, page || { name: '', brief: '', kind: '' }, panel.pages, routes)
  if (!reasons.length) return ''
  return ` 上一版链接未通过：${reasons.join('；')}。首页链 index.html；详情页面包屑中间一级链所属列表 .html；列表进详情链详情页 .html，禁止 #。`
}

function logBreadcrumbAudit(pages: PrototypePageRecord[], panel: NeedPanelState): void {
  for (const row of auditPrototypeLinks(pages, panel.pages)) {
    console.warn('[proto] 链接检查', row.name, row.reasons.join('；'))
  }
}

function mergeProtoPages(
  existing: PrototypePageRecord[],
  incoming: PrototypePageRecord[],
  panel: NeedPanelState
): PrototypePageRecord[] {
  const map = new Map(existing.map((p) => [p.name, p]))
  for (const page of incoming) {
    if (!page.name || !page.html.includes('<')) continue
    const html = isDeliverablePrototypeHtml(page.html) ? page.html : closePage(page.html)
    if (!isDeliverablePrototypeHtml(html)) {
      console.warn('[proto] 跳过不完整页面', page.name)
      continue
    }
    const spec = panel.pages.find((item) => item.name === page.name)
    const routePages = [...map.values(), { name: page.name, html }]
    const crumb = prototypeLinkGateReasons(html, spec || { name: page.name, brief: '', kind: '' }, panel.pages, routePages)
    if (crumb.length) {
      console.warn('[proto] 跳过未通过', page.name, crumb.join('；'))
      continue
    }
    map.set(page.name, { name: page.name, html })
  }
  return [...map.values()]
}

function withChrome(batch: ProtoDesignBatch, chrome: SiteChrome | null): ProtoDesignBatch {
  if (!chrome) return batch
  return {
    images: batch.images,
    pages: batch.pages.map((page) => ({ name: page.name, html: composePage(page.html, chrome) }))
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
  let last: ProtoDesignBatch = { pages: [], images: [] }
  for (let attempt = 0; attempt < 3; attempt++) {
    const sample = last.pages.find((item) => names.includes(item.name))
    const spec = batchPages.find((item) => item.name === sample?.name) || batchPages[0]
    const retryHint =
      attempt === 0
        ? ''
        : sample
          ? crumbHint(sample.html, spec, panel, routePages) ||
            ' 上一版正文被截断。请只重交这一页 main，放在 ```html 里，不要写 header 和 footer。'
          : ' 上一版正文被截断。请只重交这一页 main，放在 ```html 里，不要写 header 和 footer。'
    const content = await fetchProtoDesignerBatch(
      cred,
      panel,
      batchPages,
      batchIndex,
      totalBatches,
      retryHint
    )
    const parsed = parseDesignBatch(content)
    if (names.length === 1 && parsed.pages.length === 1 && parsed.pages[0].html.includes('<')) {
      parsed.pages[0].name = names[0]
    }
    last = withChrome(parsed, chrome)
    const ok = names.every((name) => {
      const row = last.pages.find((p) => p.name === name)
      const pageSpec = batchPages.find((p) => p.name === name)
      return Boolean(row && pageAccepted(row.html, pageSpec, panel, routePages))
    })
    if (ok) return last
    console.warn('[proto] 批次页面不完整，重试', names.join('、'))
  }
  return last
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

async function applyImagesToHtml(
  html: string,
  images: { id: string; prompt: string }[],
  brand: string,
  onEach?: (done: number, total: number, html: string) => void
): Promise<string> {
  let out = html
  const known = new Map(images.filter((image) => image.id && image.prompt).map((image) => [image.id, image]))
  const pending = [...new Set([...bodyPlaceholderIds(out), ...urlPlaceholderIds(out)])].map(
    (id) => known.get(id) || inferImagePrompts(`{{${id}}}`, brand)[0]
  )
  if (pending.length) imageGenNote(`[生图] 本批待生成 ${pending.length} 张`)
  onEach?.(0, pending.length, out)
  for (let index = 0; index < pending.length; index++) {
    const image = pending[index]
    let src = ''
    for (let attempt = 0; attempt < 2 && !src; attempt++) {
      const label = `${image.id}（第 ${index + 1}/${pending.length} 张，第 ${attempt + 1}/2 次）`
      try {
        const generated = await generateChatImage(image.prompt, label)
        src = `data:image/jpeg;base64,${generated.bytes.toString('base64')}`
      } catch {
        // 失败原因已写入生图日志
      }
    }
    if (src) {
      out = replaceUrlPlaceholder(out, image.id, src)
      out = replacePlaceholderOutsideStyle(out, image.id, src)
    }
    else imageGenNote(`[生图] 放弃 ${image.id}`)
    onEach?.(index + 1, pending.length, out)
  }
  return softenStyleBlockPlaceholders(out)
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

async function attachChromeIfNeeded(
  cred: { url: string; model: string; apiKey: string },
  panel: NeedPanelState,
  pages: PrototypePageRecord[],
  chrome: { current: SiteChrome | null }
): Promise<PrototypePageRecord[]> {
  const need = pages.some((p) => isCompletePrototypeHtml(p.html) && !isDeliverablePrototypeHtml(p.html))
  if (!need) return pages
  if (!chrome.current) {
    console.log('[proto] 页面缺顶栏或页脚，先生成公共头尾')
    chrome.current = await fetchSiteChrome(cred, panel)
  }
  if (!chrome.current) return pages
  const shared = chrome.current
  return pages.map((p) => {
    if (!isCompletePrototypeHtml(p.html) || isDeliverablePrototypeHtml(p.html)) return p
    return { name: p.name, html: applySiteChrome(p.html, shared) }
  })
}

async function finalizePrototypePages(
  pages: PrototypePageRecord[],
  images: { id: string; prompt: string }[],
  panel: NeedPanelState
): Promise<PrototypePageRecord[]> {
  if (!pages.length) return [{ name: '首页', html: fallbackPage(panel) }]
  const combined = pages.map((p) => p.html).join('\n')
  const imageMap = new Map<string, { id: string; prompt: string }>()
  for (const row of images) {
    if (row.id && row.prompt) imageMap.set(row.id, row)
  }
  for (const row of inferImagePrompts(combined, panel.brand)) {
    if (!imageMap.has(row.id)) imageMap.set(row.id, row)
  }
  const list = [...imageMap.values()]
  const filled: PrototypePageRecord[] = []
  for (const page of pages) {
    if (!isDeliverablePrototypeHtml(page.html)) continue
    let html = await applyImagesToHtml(page.html, list, panel.brand)
    if (!isCompletePrototypeHtml(html)) html = page.html
    if (!isAcceptedPrototypeHtml(html)) {
      console.warn('[proto] 验收未过（缺图或页不完整）', page.name)
      if (isDeliverablePrototypeHtml(page.html)) filled.push(page)
      continue
    }
    filled.push({ name: page.name, html })
  }
  return filled.length ? filled : [{ name: '首页', html: fallbackPage(panel) }]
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
    writePrototypePages([{ name: page?.name || '首页', html }])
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
  const batches = splitProtoBatches(panel.pages).filter((batch) => !savedNames.has(batch[0]?.name || ''))
  const imageMap = new Map<string, { id: string; prompt: string }>()
  const chrome = { current: null as SiteChrome | null }
  const pageStates: ProtoPageWork[] = panel.pages.map((page) => ({
    name: page.name,
    state: savedNames.has(page.name) ? 'shown' : 'wait'
  }))
  const firstMissing = pageStates.find((item) => item.state === 'wait')
  if (firstMissing) firstMissing.state = 'writing'
  const imageStates: ProtoImageWork[] = panel.pages.map((page) => ({
    page: page.name,
    done: 0,
    total: 0,
    state: 'wait'
  }))
  let coding = true
  const snapshot = (page?: { name: string; html: string }): ProtoWork => ({
    pages: pageStates.map((item) => ({ ...item })),
    images: imageStates.map((item) => ({ ...item })),
    coding,
    page
  })
  const push = (page?: { name: string; html: string }) => emitProtoWork(snapshot(page))
  const imageJobs: Promise<void>[] = []

  function storePage(name: string, html: string): void {
    mergedPages = mergedPages.map((item) => (item.name === name ? { name, html } : item))
    writePrototypePages(mergedPages)
    publishPreview(mergedPages, panel)
    push({ name, html })
  }

  function startPageImages(name: string): void {
    const row = mergedPages.find((item) => item.name === name)
    const image = imageStates.find((item) => item.page === name)
    if (!row || !image) return
    imageJobs.push(
      applyImagesToHtml(row.html, [...imageMap.values()], panel.brand, (done, total, html) => {
        image.done = done
        image.total = total
        image.state = total === 0 || done >= total ? 'done' : 'drawing'
        if (done > 0) storePage(name, html)
        else push()
      }).then((html) => {
        image.state = 'done'
        storePage(name, html)
      })
    )
  }

  push()
  console.log('[proto] 先生成公共头尾')
  chrome.current = await fetchSiteChrome(cred, panel).catch((error) => {
    console.error('[proto] 公共头尾失败', error instanceof Error ? error.message : error)
    return null
  })

  try {
    if (!panel.pages.length) throw new Error('panel.pages 为空')
    for (let i = 0; i < batches.length; i++) {
      const name = batches[i][0]?.name || ''
      const slot = pageStates.find((item) => item.name === name)
      if (slot && slot.state !== 'shown') slot.state = 'writing'
      push()
      console.log(`[proto] 设计师批次 ${i + 1}/${batches.length}: ${batches[i].map((p) => p.name).join('、')}`)
      const parsed = await fetchAndParseProtoBatch(cred, panel, batches[i], i, batches.length, chrome.current, mergedPages)
      const fitted = await attachChromeIfNeeded(cred, panel, parsed.pages, chrome)
      mergedPages = mergeProtoPages(mergedPages, fitted, panel)
      for (const img of parsed.images) {
        if (img.id && img.prompt) imageMap.set(img.id, img)
      }
      const ready = mergedPages.find(
        (item) => item.name === name && pageAccepted(item.html, batches[i][0], panel, mergedPages)
      )
      if (slot) slot.state = ready ? 'shown' : 'wait'
      writePrototypePages(mergedPages)
      publishPreview(mergedPages, panel)
      if (ready) {
        push(ready)
        startPageImages(name)
      } else push()
    }
  } catch (error) {
    console.error('[proto] 设计师批次失败，未完成的页会继续补', error instanceof Error ? error.message : error)
  }

  coding = false
  push()
  await Promise.all(imageJobs)

  for (let round = 0; round < 4; round++) {
    const missing = panel.pages.filter(
      (page) => !mergedPages.some((row) => row.name === page.name && isDeliverablePrototypeHtml(row.html))
    )
    if (!missing.length) break
    console.log(`[proto] 未完成，继续工作 ${round + 1}/4`, missing.map((page) => page.name).join('、'))
    const had = mergedPages.filter((row) => isDeliverablePrototypeHtml(row.html)).length
    coding = true
    for (const page of missing) {
      const slot = pageStates.find((item) => item.name === page.name)
      if (slot) slot.state = 'writing'
      push()
      const parsed = await fetchAndParseProtoBatch(cred, panel, [page], 0, panel.pages.length, chrome.current, mergedPages)
      const fitted = await attachChromeIfNeeded(cred, panel, parsed.pages, chrome)
      mergedPages = mergeProtoPages(mergedPages, fitted, panel)
      for (const img of parsed.images) {
        if (img.id && img.prompt) imageMap.set(img.id, img)
      }
      const ready = mergedPages.find(
        (item) => item.name === page.name && pageAccepted(item.html, page, panel, mergedPages)
      )
      if (slot) slot.state = ready ? 'shown' : 'wait'
      writePrototypePages(mergedPages)
      publishPreview(mergedPages, panel)
      if (ready) {
        push(ready)
        startPageImages(page.name)
      } else push()
    }
    coding = false
    push()
    await Promise.all(imageJobs)
    const gained = mergedPages.filter((row) => isDeliverablePrototypeHtml(row.html)).length
    if (gained <= had) break
  }
  const html = pickHomeHtml(mergedPages, panel)
  publishPreview(mergedPages, panel)
  logBreadcrumbAudit(mergedPages, panel)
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
  chrome.current = await fetchSiteChrome(cred, panel).catch(() => null)
  const allBatches = splitProtoBatches(panel.pages)
  const batchIndexByName = new Map<string, number>()
  allBatches.forEach((batch, i) => batch.forEach((p) => batchIndexByName.set(p.name, i)))
  for (const page of need) {
    const batch = [page]
    const idx = batchIndexByName.get(page.name) ?? 0
    const parsed = await fetchAndParseProtoBatch(cred, panel, batch, idx, allBatches.length, chrome.current, merged)
    const fitted = await attachChromeIfNeeded(cred, panel, parsed.pages, chrome)
    merged = mergeProtoPages(merged, fitted, panel)
    for (const img of parsed.images) {
      if (img.id && img.prompt) imageMap.set(img.id, img)
    }
  }
  const finalized = await finalizePrototypePages(merged, [...imageMap.values()], panel)
  writePrototypePages(finalized)
  return pickHomeHtml(finalized, panel)
}
