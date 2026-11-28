import fs from 'fs'
import path from 'path'
import { dropForeignShares } from '../../../src/utils/dropForeignShares'
import { dropTemplateTop } from '../../../src/utils/protoFloat'
import { app } from 'electron'
import { usageJson } from '../dashboard/usageLedger'
import {
  appendMessages,
  clearCozeLink,
  nextMessageId,
  readMessages,
  readPanel,
  clearStoredPrototype,
  readPrototypeHtml,
  readPrototypePages,
  writeProtoBy,
  writePrototypeHtml,
  writePrototypePages,
  type ChatMsg,
  type NeedPanelState,
  type PrototypePageRecord
} from '../agent/buildSession'
import { hasSiteFooter, hasSiteHeader, isCompletePrototypeHtml, isDeliverablePrototypeHtml } from '../agent/protoHtmlValid'
import { chatBody, modelFetch, type ApiMessage, type ApiToolCall } from '../model/chatRequest'
import { readChatCredential } from '../model/ModelConfigService'
import { htmlElements, type HtmlElement } from '../../../src/utils/protoHtmlTree'
import { englishPageFile } from '../../../src/utils/protoNav'
import { releaseCozeProto, protoTaskText } from './cozeProto'
import { fetchPublicPage } from './protoPageFetch'
import { placeNotes, purgeUntilClean } from './protoChecks'
import { emitProtoWork, type ProtoPageWork } from './protoWork'
import { getMainWindow } from '../win'

const MAX_STEPS = 24

let tail: Promise<unknown> = Promise.resolve()

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = tail.then(job, job)
  tail = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

function previewOnly(text: string): boolean {
  const compact = text.replace(/\s/g, '')
  return /^(看看预览|看一下预览|预览好了吗|预览好了没|好了没|好了没有|看看好了没|刷新预览)$/.test(compact)
}

export function protoAgentAck(text: string): string {
  return previewOnly(text) ? '右边就是现在这一版。' : '好，按这句话改右边的页面。'
}

function pushNote(text: string): void {
  const message: ChatMsg = { id: nextMessageId(readMessages('proto')), role: 'ai', text }
  appendMessages('proto', [message])
  getMainWindow()?.webContents.send('jz:build:chatPush', { phase: 'proto' as const, message })
}

function trace(line: string): void {
  try {
    const file = path.join(app.getPath('userData'), 'proto-agent.log')
    fs.appendFileSync(file, `${new Date().toISOString()} ${line.replace(/\s+/g, ' ').slice(0, 400)}\n`, 'utf8')
  } catch {
    /* 记不上也不影响画页 */
  }
}

function pageFile(name: string, file: string): string {
  return englishPageFile(file, name) || englishPageFile(name, name)
}

async function emitPages(coding: boolean, step: string, focus?: PrototypePageRecord): Promise<void> {
  const saved = readPrototypePages()
  const panel = readPanel()
  const names = panel.pages.length ? panel.pages.map((row) => row.name) : saved.map((row) => row.name)
  const pages: ProtoPageWork[] = names.map((name) => ({
    name,
    state: saved.some((row) => row.name === name && isDeliverablePrototypeHtml(row.html)) ? 'shown' : coding ? 'writing' : 'wait'
  }))
  emitProtoWork({
    pages: pages.length ? pages : [{ name: '首页', state: coding ? 'writing' : 'wait' }],
    images: [],
    coding,
    step,
    ...(focus && isDeliverablePrototypeHtml(focus.html)
      ? { page: { name: focus.name, html: focus.html } }
      : {})
  })
}

async function savePage(name: string, fileArg: string, html: string): Promise<string> {
  const pageName = name.trim()
  if (!pageName) return '没有页面名称，没有写入。'
  if (!html.includes('<')) return '没有交来 HTML，没有写入。'
  const file = pageFile(pageName, fileArg)
  if (!file) return '这一页需要英文文件名，例如 products.html。首页用 index.html。'
  const clean = await purgeUntilClean(dropTemplateTop(dropForeignShares(html)))
  const others = readPrototypePages().filter((row) => row.name !== pageName)
  writePrototypePages([...others, { name: pageName, html: clean, file }])
  const saved = readPrototypePages().find((row) => row.name === pageName)
  const stored = saved?.html || clean
  if (isDeliverablePrototypeHtml(stored) && (pageName === '首页' || !isDeliverablePrototypeHtml(readPrototypeHtml()))) {
    writePrototypeHtml(stored)
  }
  await emitPages(true, '写页面', saved || { name: pageName, html: stored, file })
  trace(`write ${pageName} ${file} ${stored.length}`)
  const gaps: string[] = []
  if (!isCompletePrototypeHtml(stored)) gaps.push('还不是完整文档，需要 doctype、html、body，style 要成对')
  if (!hasSiteHeader(stored)) gaps.push('缺网站顶栏 header')
  if (!hasSiteFooter(stored)) gaps.push('缺网站页脚 footer')
  if (gaps.length) return `已收下「${pageName}」（${file}），右边还不会显示：${gaps.join('；')}。改完再 write_page。`
  return `「${pageName}」已写到右边。文件名 ${file}。接着 look_page 看这一页。`
}

function specGaps(html: string, pageName: string, kind: string): string[] {
  const gaps: string[] = []
  const css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((item) => item[1]).join('\n')
  const visible = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
  const classNames = [...html.matchAll(/class\s*=\s*["']([^"']+)["']/gi)].map((item) => item[1])
  if (!classNames.some((value) => value.split(/\s+/).includes('container'))) gaps.push('缺版心容器，类名要用 container。文字和卡片放在里面，通栏只铺背景。')
  const h1Count = (html.match(/<h1\b/gi) || []).length
  if (h1Count !== 1) gaps.push(h1Count === 0 ? '这一页没有 h1。' : `这一页有 ${h1Count} 个 h1，只能有一个。`)
  if (/<h3\b/i.test(html) && !/<h2\b/i.test(html)) gaps.push('有 h3 却没有 h2，标题不能跳级。')
  if (/<h4\b/i.test(html) && !/<h3\b/i.test(html)) gaps.push('有 h4 却没有 h3，标题不能跳级。')
  if (!/<title\b[^>]*>\s*[^<\s][^<]*<\/title>/i.test(html)) gaps.push('缺页面 title。')
  if (!/<meta\b[^>]*name\s*=\s*["']description["'][^>]*content\s*=\s*["'][^"']+["']/i.test(html) && !/<meta\b[^>]*content\s*=\s*["'][^"']+["'][^>]*name\s*=\s*["']description["']/i.test(html)) {
    gaps.push('缺 meta description。')
  }
  const bareAlt = [...html.matchAll(/<img\b[^>]*>/gi)].filter((item) => !/\balt\s*=\s*["'][^"']+["']/i.test(item[0])).length
  if (bareAlt) gaps.push(`${bareAlt} 张图片没有 alt。`)
  if (/href\s*=\s*["']#["']/i.test(html)) gaps.push('有空链接 href="#"，不要用。')
  const badExt = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']https?:\/\/[^"']+["'][^>]*>/gi)].filter((item) => !/\btarget\s*=\s*["']_blank["']/i.test(item[0]) || !/\brel\s*=\s*["'][^"']*noopener/i.test(item[0]))
  if (badExt.length) gaps.push('外链要新窗口打开，并带 rel="noopener"。')
  if (!/box-sizing\s*:\s*border-box/i.test(css)) gaps.push('样式里要有 box-sizing: border-box。')
  if (!/:root\s*\{/.test(css)) gaps.push('颜色、圆角、阴影、间距要写在 :root 变量里。')
  if (css && !/line-height\s*:\s*1\.6\b/.test(css)) gaps.push('正文行高要用 1.6。')
  if (css && !/line-height\s*:\s*1\.(?:2\d*|30*)\b/.test(css)) gaps.push('标题行高要用 1.2 到 1.3。')
  if (/(?:^|})\s*(?:main\s*>\s*)?section\b[^{]*\{[^}]*margin-bottom\s*:/i.test(css)) gaps.push('模块之间不要用 margin-bottom，只用 margin-top。')
  const home = pageName === '首页' || /宣传/.test(kind)
  if (home && /面包屑|breadcrumb/i.test(visible)) gaps.push('首页不要面包屑。')
  const detail = kind === '详情页' || (/详情/.test(pageName) && !/列表/.test(kind))
  if (detail) {
    if (!/面包屑|breadcrumb/i.test(visible)) gaps.push('详情页要有面包屑，最后一项是当前标题。')
    if (!/相关推荐|相关产品|相关案例|相关新闻|同类|更多案例|更多产品|推荐阅读/.test(visible)) gaps.push('详情页要有相关推荐，标题用 h2。')
  }
  return gaps
}

const MOBILE_MENU = /mobile|drawer|offcanvas|off-canvas|hamburger|nav-toggle|menu-panel/i

function inMobileMenu(el: HtmlElement): boolean {
  for (let node: HtmlElement | null = el; node; node = node.parent) {
    if (MOBILE_MENU.test(node.attrs)) return true
  }
  return false
}

function headerGaps(html: string, panel: NeedPanelState): string[] {
  const header = html.match(/<header\b[\s\S]*?<\/header>/i)?.[0] || ''
  if (!header) return []
  const gaps: string[] = []
  const els = htmlElements(header)
  const onBar = (el: HtmlElement) => !inMobileMenu(el)
  if (panel.pages.some((page) => /搜索/.test(page.name))) {
    const box = els.some((el) => onBar(el) && (
      (el.name === 'input' && /type\s*=\s*["']search["']|name\s*=\s*["']q["']|placeholder\s*=\s*["'][^"']*搜索/i.test(el.attrs))
      || (el.name === 'form' && /search/i.test(el.attrs) && els.some((child) => child.name === 'input' && child.start > el.start && child.closeEnd <= el.closeEnd && onBar(child)))
    ))
    if (!box) gaps.push('顶栏没有搜索框。放在导航右侧，只放一个。不要把搜索结果写进导航菜单。')
  }
  const names = new Set<string>()
  const walk = (cols: { name: string; children?: { name: string }[] }[]) => {
    for (const col of cols || []) {
      names.add(col.name.replace(/\s/g, ''))
      if (col.children?.length) walk(col.children)
    }
  }
  walk(panel.columns)
  for (const page of panel.pages) names.add(page.name.replace(/\s/g, ''))
  const counts = new Map<string, number>()
  for (const el of els) {
    if ((el.name !== 'a' && el.name !== 'button') || !el.closed || !onBar(el)) continue
    if (els.some((child) => child !== el && (child.name === 'a' || child.name === 'button') && child.start > el.start && child.closeEnd <= el.closeEnd)) continue
    const text = header.slice(el.openEnd, el.closeStart).replace(/<[^>]+>/g, '').replace(/\s+/g, '')
    if (text.length < 2 || text.length > 12 || names.has(text)) continue
    counts.set(text, (counts.get(text) || 0) + 1)
  }
  for (const [text, count] of counts) {
    if (count > 1) gaps.push(`顶栏里「${text}」出现了 ${count} 次，只留一颗。`)
  }
  return gaps
}

function panelFacts(panel: NeedPanelState): string {
  return [
    panel.phone,
    panel.address,
    panel.hours,
    panel.email,
    panel.icp,
    panel.slogan,
    panel.notes,
    panel.must.join(' '),
    ...panel.pages.map((page) => `${page.name} ${page.brief}`)
  ]
    .filter(Boolean)
    .join('\n')
}

async function lookPage(name: string): Promise<string> {
  const pageName = name.trim()
  const page = readPrototypePages().find((row) => row.name === pageName)
  if (!page) return `还没有「${pageName}」。先 write_page。`
  const panel = readPanel()
  const facts = panelFacts(panel)
  const visible = page.html
    .replace(/<style[\s>][\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s>][\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
  const lines: string[] = []
  if (!isDeliverablePrototypeHtml(page.html)) lines.push('这一页还不完整，右边不会显示。')
  const phones = visible.match(/1[3-9]\d{9}|\d{3,4}-\d{7,8}/g) || []
  const unknownPhone = phones.filter((item) => !facts.includes(item))
  if (unknownPhone.length) lines.push(`出现了需求里没有的电话：${[...new Set(unknownPhone)].join('、')}`)
  const percents = visible.match(/\d+(?:\.\d+)?%/g) || []
  const unknownPercent = percents.filter((item) => !facts.includes(item))
  if (unknownPercent.length) lines.push(`出现了需求里没有的百分比：${[...new Set(unknownPercent)].join('、')}`)
  const prices = visible.match(/[¥￥]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*元/g) || []
  const unknownPrice = prices.filter((item) => !facts.includes(item.replace(/\s/g, '')))
  if (unknownPrice.length) lines.push(`出现了需求里没有的价格：${[...new Set(unknownPrice)].join('、')}`)
  const files = new Set(readPrototypePages().map((row) => row.file).filter(Boolean))
  files.add('index.html')
  const hrefs = [...page.html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((item) => item[1])
  const missing = hrefs.filter((href) => {
    const raw = href.trim()
    if (!raw || raw.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('//')) return false
    let last = ''
    try {
      last = decodeURIComponent(raw.split('/').pop()?.split(/[?#]/)[0] || '').toLowerCase()
    } catch {
      return true
    }
    const file = !last || last === '/' || last === 'index' ? 'index.html' : last.endsWith('.html') ? last : `${last}.html`
    return !files.has(file)
  })
  if (missing.length) lines.push(`这些链接还没有对应页面：${[...new Set(missing)].slice(0, 8).join('、')}`)
  const kind = panel.pages.find((item) => item.name === pageName)?.kind || ''
  lines.push(...specGaps(page.html, pageName, kind))
  lines.push(...headerGaps(page.html, panel))
  lines.push(...(await placeNotes(page.html)))
  const textLen = visible.replace(/\s+/g, '').length
  if (textLen < 80) lines.push('正文太少。')
  trace(`look ${pageName} ${lines.length}`)
  if (!lines.length) return `「${pageName}」能在右边显示。正文大约 ${textLen} 字。没有看到编造的电话、价格或百分比，链接也都有页面。这次没有核对客人要求的改动是否已经出现在页面上。`
  return [`「${pageName}」看到这些：`, ...lines].join('\n')
}

type Tool = { name: string; description: string; parameters: Record<string, unknown>; run: (args: Record<string, unknown>) => string | Promise<string> }

function tools(): Tool[] {
  return [
    {
      name: 'list_pages',
      description: '列出已经写下的页面。',
      parameters: { type: 'object', properties: {} },
      run: () => {
        const rows = readPrototypePages()
        if (!rows.length) return '还没有页面。'
        return rows.map((row) => `${row.name} ${row.file || ''} ${isDeliverablePrototypeHtml(row.html) ? '已显示' : '未显示'}`).join('\n')
      }
    },
    {
      name: 'read_page',
      description: '读回某一页已经写下的 HTML。',
      parameters: {
        type: 'object',
        properties: { name: { type: 'string', description: '页面名称' } },
        required: ['name']
      },
      run: (args) => {
        const name = String(args.name || '').trim()
        const page = readPrototypePages().find((row) => row.name === name)
        if (!page) return `还没有「${name}」。`
        const html = page.html
        return html.length > 14000 ? `${html.slice(0, 14000)}\n\n（后面还有 ${html.length - 14000} 字，这一次没有附上）` : html
      }
    },
    {
      name: 'write_page',
      description: '写入某一页的完整 HTML，并显示到右边。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '页面名称，和需求里的页名一致' },
          file: { type: 'string', description: '英文文件名。首页是 index.html' },
          html: { type: 'string', description: '这一页的完整 HTML' }
        },
        required: ['name', 'html']
      },
      run: (args) => savePage(String(args.name || ''), String(args.file || ''), String(args.html || ''))
    },
    {
      name: 'fetch_page',
      description: '打开一个公开网页，取回标题和正文。正文是整理后的文字，不是 HTML，也没有对方的样式代码。',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string', description: '网页地址，以 http 或 https 开头' } },
        required: ['url']
      },
      run: (args) => fetchPublicPage(String(args.url || ''))
    },
    {
      name: 'look_page',
      description: '查看某一页现在的结果：缺顶栏页脚、缺搜索框、顶栏同一颗按钮出现两次、缺版心、缺 h1 或 title、链接没有页面、需求里没有的电话价格百分比，以及字压在图上、按钮压住图、卡片标题不在自己的图下面。这些问题还在就不能停。',
      parameters: {
        type: 'object',
        properties: { name: { type: 'string', description: '页面名称' } },
        required: ['name']
      },
      run: (args) => lookPage(String(args.name || ''))
    }
  ]
}

function systemPrompt(): string {
  return [
    '你在做企业官网。每一页自己写样式，类名自己起，不要用 Bootstrap 的类名。',
    '栏目、口号、要与不要以需求为准。',
    '照片用 Unsplash（https://images.unsplash.com/），不要把首屏改成纯色。不要另写右下角的微信客服按钮。不要 Facebook、X、Instagram、Pinterest 这些国外分享，顶栏里的那一排也去掉。',
    '每一页是完整文档，要有顶栏 header 和页脚 footer。首页文件名 index.html，其他页用英文文件名，导航 href 用这些文件名。需求里有搜索结果页时，顶栏导航右侧放一个搜索框，只放一个，不要再加「搜索」或「搜索结果」菜单。申请试用这类行动按钮在顶栏只放一颗，不要导航里一颗、最右边再一颗。',
    '用 write_page 保存。保存后用 look_page 看，结果里写了问题就改完再 write_page。字压在图片上、圆形按钮压住图片、卡片标题不在自己的图下面，都要改：字离开图片或给字一块不透明的底，标题留在自己那张图的正下方。不要靠缩小字号解决。这几条还在就不能停。',
    '需求里没有的电话、地址、价格、认证、百分比不要写。',
    '配图用 Unsplash 的真实照片，地址以 https://images.unsplash.com/ 开头。不要扁平插画，不要用纯色块冒充产品或首屏。',
    '栏目页、列表页不要排成纯文字。每一条有照片、标题和一句摘要。同一列表只用一种排法：上图下文（图、标题、摘要或标签、时间或分类、去详情），或左图右文。同排卡片顶部对齐。没有条目时写出空状态。分页要有上一页、页码、下一页，当前页能看出来。',
    '版心容器的类名用 container。通栏只铺背景，文字和卡片放在 container 里。模块和模块之间只用 margin-top，不用 margin-bottom。面包屑、标题区可以用更小的间距，但要写注释 /*特殊区块，不使用默认组件外间距*/。卡片内边距、标题和正文的距离算内间距。',
    '每个页面只有一个 h1，标题按 h1、h2、h3 不跳级。列表页的 h1 是栏目名，详情页的 h1 是这一条的标题。卡片标题和正文小标题不要用 h1。详情正文从 h2 写起。每个页面要有 title 和 meta description。图片要有 alt。正文行高 1.6，标题行高 1.2 到 1.3。',
    '外链用 target="_blank" 和 rel="noopener"。不要 href="#"。样式里写 box-sizing: border-box。颜色、圆角、阴影、间距放在 :root 变量里。按钮分主按钮、次按钮、文字按钮三种。',
    '首页不要面包屑，顺序是页头、首屏、业务模块、页脚。详情页要有面包屑，最后一项是当前标题。详情要有相关推荐，标题用 h2。详情若是左右两栏，整组放在 container 里，窄屏时侧栏放到正文下面，侧栏里不放正文。',
    '手机上打开菜单时，菜单浮在页面上，不把正文往下推。不要写返回顶部，程序会在右下角加一颗。微信按钮也由程序加在返回顶部上面，不要自己再写一颗。',
    '客户自己的旧网站地址才用 fetch_page，只看栏目，不照抄原文和图片。',
    '需求里的每一页都要写。每一页都 look_page 过，字压在图上和圆形按钮压住图的都改完，查看里写的缺项也改完，才能停止。停止时用一句话说明写了哪些页。'
  ].join('\n')
}

async function purgeStoredPages(): Promise<void> {
  const pages = readPrototypePages()
  const next: PrototypePageRecord[] = []
  let changed = false
  for (const page of pages) {
    if (!isDeliverablePrototypeHtml(page.html)) {
      next.push(page)
      continue
    }
    const clean = await purgeUntilClean(dropTemplateTop(dropForeignShares(page.html)))
    if (clean !== page.html) changed = true
    next.push(clean === page.html ? page : { ...page, html: clean })
  }
  if (!changed) return
  writePrototypePages(next)
  const home = next.find((page) => page.name === '首页' && isDeliverablePrototypeHtml(page.html))
  if (home) writePrototypeHtml(home.html)
  console.log('[proto] 检查未通过，已删掉不合标准的块')
}

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const data = JSON.parse(raw) as unknown
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

async function runLoop(user: string): Promise<string> {
  const cred = readChatCredential('design')
  const kit = tools()
  const schema = kit.map((tool) => ({
    type: 'function',
    function: { name: tool.name, description: tool.description, parameters: tool.parameters }
  }))
  const messages: ApiMessage[] = [
    { role: 'system', content: systemPrompt() },
    { role: 'user', content: user }
  ]
  let think = true
  let nudged = false
  let lastText = ''
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const res = await modelFetch(
      cred.url,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${cred.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(chatBody(cred.url, cred.model, messages, { think, cap: 'official', maxTokens: 32000, tools: schema, toolChoice: 'auto' }))
      },
      600_000
    )
    const body = (await usageJson(res, 'design')) as {
      error?: { message?: string }
      choices?: { message?: { content?: string; reasoning_content?: string; tool_calls?: ApiToolCall[] } }[]
    }
    if (!res.ok) {
      const reason = body.error?.message || `画页模型返回 ${res.status}`
      if (think && /thinking|tool_choice|reasoning_content|enable_thinking/i.test(reason)) {
        think = false
        step -= 1
        continue
      }
      throw new Error(reason)
    }
    const message = body.choices?.[0]?.message
    const content = message?.content?.trim() || ''
    const reasoning = message?.reasoning_content?.trim() || ''
    const calls = message?.tool_calls || []
    if (content) lastText = content
    if (!calls.length) {
      const shown = readPrototypePages().some((row) => isDeliverablePrototypeHtml(row.html))
      if (!shown && !nudged && step < MAX_STEPS - 1) {
        nudged = true
        messages.push({ role: 'assistant', content: content || '', reasoning_content: reasoning || '已看过' })
        messages.push({ role: 'user', content: '页面还没写到右边。用 write_page 交完整 HTML，然后 look_page。' })
        continue
      }
      if (shown) await purgeStoredPages()
      return content || '页面写好了，右边就是这一版。要改直接说。'
    }
    messages.push({ role: 'assistant', content, reasoning_content: reasoning || '已看过', tool_calls: calls })
    for (const call of calls) {
      const name = call.function?.name || ''
      const tool = kit.find((item) => item.name === name)
      let result = '没有这个工具。'
      if (tool) {
        try {
          result = await tool.run(parseArgs(call.function?.arguments || '{}'))
        } catch (error) {
          result = error instanceof Error ? error.message : '工具没有跑成'
        }
      }
      trace(`tool ${name} ${result.slice(0, 120)}`)
      messages.push({ role: 'tool', content: result.slice(0, 16000) || '没有内容', tool_call_id: call.id || name })
    }
  }
  return lastText || '这一轮先停在这里。右边有的页面可以先看，要改直接说。'
}

function takeOver(): void {
  writeProtoBy('agent')
  releaseCozeProto()
  clearCozeLink()
}

export function runProtoAgent(): Promise<{ panel: NeedPanelState; html: string }> {
  return enqueue(async () => {
    clearStoredPrototype()
    takeOver()
    await emitPages(true, '写页面')
    try {
      const fresh = '现在没有旧页面。按需求把每一页新写出来。不要接着旧稿改。'
      const text = await runLoop(`${protoTaskText(readPanel())}\n\n${fresh}`)
      const home = readPrototypePages().find((row) => row.name === '首页' && isDeliverablePrototypeHtml(row.html))
      const any = readPrototypePages().find((row) => isDeliverablePrototypeHtml(row.html))
      const html = home?.html || any?.html || ''
      if (html) writePrototypeHtml(html)
      await emitPages(false, '', home || any)
      pushNote(text)
      return { panel: readPanel(), html }
    } catch (error) {
      const detail = error instanceof Error ? error.message : '页面没有写完'
      trace(`fail ${detail}`)
      await emitPages(false, '')
      pushNote(detail)
      throw error
    }
  })
}

export function reviseProtoAgent(text: string): Promise<void> {
  return enqueue(async () => {
    if (previewOnly(text)) {
      const html = readPrototypeHtml()
      await emitPages(false, '', html ? { name: '首页', html, file: 'index.html' } : undefined)
      return
    }
    takeOver()
    await emitPages(true, '改页面')
    try {
      const note = await runLoop(`客人要改原型。先 list_pages，读要改的那一页，只改他点名的那一块，用 write_page 交回完整页面。布局、class 和脚本保持这一页现在这样。\n\n${text}`)
      const home = readPrototypePages().find((row) => row.name === '首页' && isDeliverablePrototypeHtml(row.html))
      const any = readPrototypePages().find((row) => isDeliverablePrototypeHtml(row.html))
      if (home?.html || any?.html) writePrototypeHtml(home?.html || any?.html || '')
      await emitPages(false, '', home || any)
      pushNote(note)
    } catch (error) {
      const detail = error instanceof Error ? error.message : '这一次没有改成'
      trace(`revise ${detail}`)
      await emitPages(false, '')
      pushNote(detail)
    }
  })
}
