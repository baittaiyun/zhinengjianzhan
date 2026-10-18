/** 在不显示的窗口里真打开原型页（滚动条藏掉，375 就是手机的 375）：375 宽会不会整页横滚；brief 要的筛选、排序、标签点了有没有用（原型分页只是展示，不查）。 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { BrowserWindow } from 'electron'
import { appendPageStyle } from './protoCssGap'

export type RenderOp = '筛选' | '排序' | '分页' | '标签'
export type OverflowCulprit = { sel: string; block: string; right: number; width: string; minWidth: string; html: string }
export type OverflowHit = { width: number; view: number; culprits: OverflowCulprit[] }
export type OpResult = { op: RenderOp; ok: boolean; why: string; block: string }
export type MobileHeader = { brand: boolean; menu: boolean; extras: { sel: string; text: string }[] }

const FAKE_IMG = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="100%" height="100%" fill="#ccd"/></svg>')}`
const NO_DIALOG = '<style>::-webkit-scrollbar{display:none}</style><script>window.alert=function(){};window.confirm=function(){return true};window.prompt=function(){return ""}</script>'
const LOAD_MS = 10_000
const RUN_MS = 15_000

export function briefOps(brief: string): RenderOp[] {
  const out: RenderOp[] = []
  if (/筛选|过滤/.test(brief)) out.push('筛选')
  if (/排序/.test(brief)) out.push('排序')
  if (/标签页|标签切换|选项卡|tab\s*切换/i.test(brief)) out.push('标签')
  return out
}

function renderable(html: string): string {
  const doc = html.replace(/\{\{[a-z0-9-]+\}\}/gi, FAKE_IMG)
  return /<head\b[^>]*>/i.test(doc) ? doc.replace(/<head\b[^>]*>/i, (m) => m + NO_DIALOG) : NO_DIALOG + doc
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function timeout<T>(job: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([job, sleep(ms).then(() => Promise.reject(new Error(`${what}超时`)))])
}

async function inPage<T>(html: string, width: number, run: (win: BrowserWindow) => Promise<T>): Promise<T> {
  const file = path.join(os.tmpdir(), `jz-proto-check-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.html`)
  fs.writeFileSync(file, renderable(html), 'utf-8')
  const win = new BrowserWindow({
    show: false,
    width,
    height: 900,
    useContentSize: true,
    skipTaskbar: true,
    webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  try {
    await timeout(win.loadFile(file), LOAD_MS, '打开页面')
    await sleep(300)
    return await timeout(run(win), RUN_MS, '检查页面')
  } finally {
    if (!win.isDestroyed()) win.destroy()
    fs.rmSync(file, { force: true })
  }
}

const OVERFLOW_JS = String.raw`(() => {
  const view = document.documentElement.clientWidth
  const width = Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0)
  if (width <= view + 1) return { width, view, culprits: [] }
  const skip = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p)
      if (cs.position === 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') return true
      if (p !== el && cs.overflowX !== 'visible') return true
    }
    return false
  }
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + [...el.classList].slice(0, 3).map((c) => '.' + c).join('')
  const culprits = []
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect()
    if (!r.width || r.right <= view + 1) continue
    const parent = el.parentElement
    if (parent && parent !== document.body && parent.getBoundingClientRect().right > view + 1) continue
    if (skip(el)) continue
    const cs = getComputedStyle(el)
    const block = el.closest('[data-block]')
    culprits.push({
      sel: name(el),
      block: block ? block.getAttribute('data-block') || '' : el.closest('header') ? 'header' : el.closest('footer') ? 'footer' : '',
      right: Math.round(r.right),
      width: cs.width,
      minWidth: cs.minWidth,
      html: el.outerHTML.replace(/\s+/g, ' ').slice(0, 240)
    })
    if (culprits.length >= 6) break
  }
  return { width, view, culprits }
})()`

/** 按这个宽度打开，整页比屏幕宽就返回撑宽的元素；不横滚或者没查成返回 null */
export async function overflowAt(html: string, width: number): Promise<OverflowHit | null> {
  try {
    const hit = await inPage(html, width, (win) => win.webContents.executeJavaScript(OVERFLOW_JS, true) as Promise<OverflowHit>)
    if (Math.abs(hit.view - width) > 25) {
      console.warn(`[proto] ${width} 宽检查窗口宽度不对，跳过`, hit.view)
      return null
    }
    return hit.width > hit.view + 1 && hit.culprits.length ? hit : null
  } catch (error) {
    console.warn(`[proto] ${width} 宽检查没跑成`, error instanceof Error ? error.message : String(error))
    return null
  }
}

export function overflowAt375(html: string): Promise<OverflowHit | null> {
  return overflowAt(html, 375)
}

export type SparseHit = { sel: string; block: string; width: number; height: number; content: number }

const SPARSE_CONTENT = 100
const SPARSE_GAP = 150

const SPARSE_JS = String.raw`(() => {
  const out = []
  const tops = [...document.querySelectorAll('body section')].filter((el) => !el.parentElement.closest('section') && !el.closest('header,footer'))
  for (const el of tops) {
    const r = el.getBoundingClientRect()
    if (!r.height || getComputedStyle(el).display === 'none') continue
    let top = Infinity
    let bottom = -Infinity
    for (const child of el.querySelectorAll('*')) {
      const cs = getComputedStyle(child)
      if (cs.position === 'absolute' || cs.position === 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') continue
      if (child.children.length && !(child.textContent || '').trim() && !child.querySelector('img,svg,input,select,button,video,canvas')) continue
      const cr = child.getBoundingClientRect()
      if (!cr.width || !cr.height) continue
      if (child.children.length && cr.height > r.height - 4) continue
      top = Math.min(top, cr.top)
      bottom = Math.max(bottom, cr.bottom)
    }
    if (top === Infinity) continue
    const content = Math.round(bottom - top)
    const block = el.getAttribute('data-block') || ''
    const sel = block ? 'section[data-block="' + block + '"]' : el.id ? 'section#' + el.id : ''
    if (!sel) continue
    out.push({ sel, block, width: innerWidth, height: Math.round(r.height), content })
  }
  return out
})()`

/** 内容很矮、上下留白很大的顶层板块（多半是筛选条、标签条单独成了一块）；没查成返回空 */
export async function sparseSections(html: string): Promise<SparseHit[]> {
  const out: SparseHit[] = []
  for (const width of [1280, 375]) {
    try {
      const rows = (await inPage(html, width, (win) => win.webContents.executeJavaScript(SPARSE_JS, true))) as SparseHit[]
      for (const row of rows) {
        if (row.content > SPARSE_CONTENT || row.height - row.content < SPARSE_GAP) continue
        if (!out.some((hit) => hit.sel === row.sel)) out.push(row)
      }
    } catch (error) {
      console.warn(`[proto] ${width} 宽留白检查没跑成`, error instanceof Error ? error.message : String(error))
    }
  }
  return out
}

export function tightenSparseCss(hits: SparseHit[]): string {
  return hits.map((hit) => `${hit.sel}{padding-top:24px!important;padding-bottom:24px!important;min-height:0!important;height:auto!important}`).join('')
}

const OP_JS = String.raw`(async (op) => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const shown = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) && getComputedStyle(el).visibility !== 'hidden'
  const items = () => [...document.querySelectorAll('[data-item]')].filter((el) => !el.closest('header,footer') && shown(el))
  const order = () => items()
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left)
    .map((x) => (x.el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60))
    .join('|')
  const look = () => (items().length ? order() : document.body.innerText)
  const label = (el) => [typeof el.className === 'string' ? el.className : '', el.id, el.getAttribute('aria-label') || '', el.getAttribute('role') || '', Object.keys(el.dataset || {}).join(' ')].join(' ')
  const near = (el, re) => { for (let p = el; p && p !== document.body; p = p.parentElement) if (re.test(label(p))) return true; return false }
  const blockOf = (el) => { const b = el && el.closest('[data-block]'); return b ? b.getAttribute('data-block') || '' : '' }
  const most = () => {
    const blocks = [...document.querySelectorAll('[data-block]')]
    blocks.sort((a, b) => b.querySelectorAll('[data-item]').length - a.querySelectorAll('[data-item]').length)
    return blocks[0] ? blocks[0].getAttribute('data-block') || '' : ''
  }
  const inBody = (el) => !el.closest('header,footer,.breadcrumb,[class*=breadcrumb]') && shown(el)
  const CLICK = 'button,a,[role=tab],[role=button],label,li,span,input[type=radio],input[type=checkbox],[data-filter],[data-sort],[data-page],[data-tab]'
  const RE = {
    筛选: /filter|筛选|categor|industry|chip|cat-|tag-|\bcats?\b/i,
    排序: /sort|排序|order/i,
    分页: /paginat|pager|page-nav|分页|pages\b/i,
    标签: /tab/i
  }
  const NOT = {
    筛选: /sort|排序|paginat|pager|分页/i,
    排序: /paginat|pager|分页/i,
    分页: /filter|筛选|sort|排序/i,
    标签: /filter|筛选|sort|排序|paginat|pager|分页/i
  }
  const fail = (why, el) => ({ op, ok: false, why, block: blockOf(el) || most() })
  const pass = (el) => ({ op, ok: true, why: '', block: blockOf(el) })
  const selects = [...document.querySelectorAll('select')].filter((el) => inBody(el) && near(el, RE[op]) && !near(el, NOT[op]))
  let ctrls = [...document.querySelectorAll(CLICK)].filter((el) => inBody(el) && near(el, RE[op]) && !near(el, NOT[op]))
  ctrls = ctrls.filter((el) => !ctrls.some((other) => other !== el && el.contains(other)))
  if (op === '分页') {
    const two = ctrls.filter((el) => /^\s*2\s*$/.test(el.textContent || '') || el.getAttribute('data-page') === '2')
    const nextBtn = ctrls.filter((el) => /下一页|next|›|»|→|>/i.test((el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '')))
    ctrls = [...two, ...nextBtn]
  }
  if (op === '标签') ctrls = ctrls.filter((el) => el.getAttribute('aria-selected') !== 'true' && !/\b(active|current|on|is-active)\b/.test(typeof el.className === 'string' ? el.className : ''))
  if (!ctrls.length && !selects.length) return fail('brief 要' + op + '，页面上找不到' + op + '的按钮', null)
  for (const sel of selects) {
    const base = look()
    for (const opt of [...sel.options]) {
      if (opt.selected) continue
      sel.value = opt.value
      sel.dispatchEvent(new Event('input', { bubbles: true }))
      sel.dispatchEvent(new Event('change', { bubbles: true }))
      await wait(150)
      if (look() !== base) return pass(sel)
    }
  }
  for (const el of ctrls.slice(0, 8)) {
    const base = look()
    const wrap = el.closest('nav,ul,ol,div') || el.parentElement
    const baseWrap = wrap ? wrap.innerHTML : ''
    const baseText = document.body.innerText
    el.click()
    await wait(150)
    if (op === '分页' && (look() !== base || (wrap && wrap.innerHTML !== baseWrap))) return pass(el)
    if (op === '标签' && document.body.innerText !== baseText) return pass(el)
    if ((op === '筛选' || op === '排序') && look() !== base) return pass(el)
  }
  const first = ctrls[0] || selects[0]
  const want = { 筛选: '显示的条目没有变', 排序: '条目顺序没有变', 分页: '显示的条目和当前页码都没有变', 标签: '显示的内容没有变' }
  return fail('点了' + op + '，' + want[op], first)
})`

const HEADER_JS = String.raw`(() => {
  const head = [...document.querySelectorAll('header')].find((h) => !h.closest('main,article,blockquote,figure,aside'))
  if (!head) return { brand: false, menu: false, extras: [] }
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0' && r.right > 0 && r.left < innerWidth && r.bottom > 0
  }
  const label = (el) => [typeof el.className === 'string' ? el.className : '', el.id, el.getAttribute('aria-label') || '', el.getAttribute('aria-controls') || '', (el.textContent || '').trim()].join(' ')
  let ctrls = [...head.querySelectorAll('a,button,input,select,textarea,form,[role=button]')].filter(shown)
  ctrls = ctrls.filter((el) => !ctrls.some((other) => other !== el && other.contains(el)))
  const brand = ctrls.find((el) => /brand|logo/i.test(label(el)) || el.querySelector('img,.logo,[class*=logo],[class*=brand]') || /(^|\/)(index\.html)?$/.test(el.getAttribute('href') || '-'))
  const menu = ctrls.find((el) => el !== brand && /menu|toggle|burger|hamburger|drawer|菜单|导航/i.test(label(el)))
  const extras = ctrls.filter((el) => el !== brand && el !== menu)
  const path = (el) => {
    const parts = []
    for (let p = el; p && p !== head; p = p.parentElement) parts.unshift(p.tagName.toLowerCase() + ':nth-child(' + ([...p.parentElement.children].indexOf(p) + 1) + ')')
    return 'header' + (head.id ? '#' + head.id : '') + [...head.classList].map((c) => '.' + c).join('') + ' > ' + parts.join(' > ')
  }
  const pick = (el) => {
    const cls = [...el.classList].map((c) => '.' + CSS.escape(c)).join('')
    if (cls) {
      const sel = 'header ' + el.tagName.toLowerCase() + cls
      const all = [...document.querySelectorAll(sel)]
      if (all.every((x) => extras.includes(x) || !shown(x))) return sel
    }
    return path(el)
  }
  return { brand: !!brand, menu: !!menu, extras: extras.map((el) => ({ sel: pick(el), text: ((el.textContent || '').trim() || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.tagName.toLowerCase()).replace(/\s+/g, ' ').slice(0, 20) })) }
})()`

/** 375 宽顶栏只该有左边商标、右边菜单按钮；没查成返回 null */
export async function mobileHeaderAt375(html: string): Promise<MobileHeader | null> {
  try {
    return await inPage(html, 375, (win) => win.webContents.executeJavaScript(HEADER_JS, true) as Promise<MobileHeader>)
  } catch (error) {
    console.warn('[proto] 窄屏顶栏检查没跑成', error instanceof Error ? error.message : String(error))
    return null
  }
}

export type HeaderFit = { width: number; wrapped: string[]; overflow: boolean }
export type HeaderFitResult = { html: string; before: HeaderFit[]; after: HeaderFit[]; steps: string[] }

const FIT_WIDTHS = [1280, 1180, 1100, 1024, 960, 900, 840, 800, 760, 721]
const NOWRAP_HEADER_CSS = 'header nav a,header nav button{white-space:nowrap}'
const HEADER_SEARCH_SEL = 'header form[role="search"],header form.search,header form:has(input[type="search"])'

const HEADER_FIT_JS = String.raw`(() => {
  const head = [...document.querySelectorAll('header')].find((h) => !h.closest('main,article,blockquote,figure,aside'))
  if (!head) return { width: innerWidth, wrapped: [], overflow: false }
  const shown = (el) => {
    for (let p = el; p && p !== head; p = p.parentElement) {
      const cs = getComputedStyle(p)
      if (cs.position === 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') return false
    }
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }
  const lines = (el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const tops = [...range.getClientRects()].filter((r) => r.width > 0).map((r) => r.top).sort((a, b) => a - b)
    return tops.filter((t, i) => i === 0 || t - tops[i - 1] > 4).length
  }
  const view = document.documentElement.clientWidth
  const wrapped = [...head.querySelectorAll('a,button')]
    .filter((el) => shown(el) && (el.textContent || '').trim() && lines(el) > 1)
    .map((el) => (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 12))
  const overflow = [...head.querySelectorAll('*')].some((el) => shown(el) && el.getBoundingClientRect().right > view + 1)
  return { width: innerWidth, wrapped: [...new Set(wrapped)], overflow }
})()`

const NARROW_HEADER_RULES_JS = String.raw`(() => {
  const head = [...document.querySelectorAll('header')].find((h) => !h.closest('main,article,blockquote,figure,aside'))
  if (!head) return []
  const out = []
  const visit = (rules, narrow) => {
    for (const r of rules) {
      if (r instanceof CSSMediaRule) {
        const m = /max-width:\s*(\d+)px/.exec(r.media.mediaText)
        const w = m ? Number(m[1]) : 0
        visit(r.cssRules, narrow || (w >= 480 && w <= 800))
      } else if (narrow && r instanceof CSSStyleRule) {
        let hit = false
        try { hit = [...document.querySelectorAll(r.selectorText)].some((el) => head.contains(el)) } catch (e) {}
        if (hit) out.push(r.cssText)
      }
    }
  }
  for (const sheet of document.styleSheets) {
    try { visit(sheet.cssRules, false) } catch (e) {}
  }
  return out
})()`

/** 一个窗口里从宽到窄挨个改宽度，查顶栏有没有折行、挤出屏幕 */
async function headerFitBad(html: string): Promise<HeaderFit[]> {
  return inPage(html, FIT_WIDTHS[0], async (win) => {
    const bad: HeaderFit[] = []
    for (const width of FIT_WIDTHS) {
      win.setContentSize(width, 900)
      await sleep(120)
      const row = (await win.webContents.executeJavaScript(HEADER_FIT_JS, true)) as HeaderFit
      if (row.wrapped.length || row.overflow) bad.push(row)
    }
    return bad
  })
}

/** 比最宽的出问题宽度宽一档，媒体查询就写到那一档前 */
function breakAbove(bad: HeaderFit[]): number {
  const top = Math.max(...bad.map((row) => row.width))
  const wider = FIT_WIDTHS.filter((w) => w > top)
  return wider.length ? Math.min(...wider) - 1 : top
}

/** 720 到 1280 宽顶栏导航不能折行、不能挤出屏幕：先让文字不换行，再藏搜索框，还挤就把手机顶栏提前用上；没查成返回 null */
export async function fitHeader(html: string): Promise<HeaderFitResult | null> {
  try {
    const before = await headerFitBad(html)
    const steps: string[] = []
    let next = html
    let bad = before
    if (bad.length && !next.includes(NOWRAP_HEADER_CSS)) {
      next = appendPageStyle(next, NOWRAP_HEADER_CSS)
      steps.push('导航文字不换行')
      bad = await headerFitBad(next)
    }
    if (bad.length) {
      const at = breakAbove(bad)
      next = appendPageStyle(next, `@media (max-width:${at}px){${HEADER_SEARCH_SEL}{display:none!important}}`)
      steps.push(`${at}px 以下藏搜索框`)
      bad = await headerFitBad(next)
    }
    if (bad.length) {
      const rules = (await inPage(next, 375, (win) => win.webContents.executeJavaScript(NARROW_HEADER_RULES_JS, true))) as string[]
      if (rules.length) {
        const at = breakAbove(bad)
        next = appendPageStyle(next, `@media (max-width:${at}px){${rules.join('')}}`)
        steps.push(`${at}px 以下换成手机顶栏`)
        bad = await headerFitBad(next)
      }
    }
    return { html: next, before, after: bad, steps }
  } catch (error) {
    console.warn('[proto] 中等宽度顶栏检查没跑成', error instanceof Error ? error.message : String(error))
    return null
  }
}

export function hideOnNarrowCss(sels: string[]): string {
  return `@media (max-width:720px){${sels.join(',')}{display:none!important}}`
}

/** 每种交互单独打开一次页面去点，免得前一个点击影响后一个 */
export async function checkInteractions(html: string, ops: RenderOp[]): Promise<OpResult[]> {
  const out: OpResult[] = []
  for (const op of ops) {
    try {
      out.push(await inPage(html, 1280, (win) => win.webContents.executeJavaScript(`${OP_JS}(${JSON.stringify(op)})`, true) as Promise<OpResult>))
    } catch (error) {
      console.warn('[proto] 交互检查没跑成', op, error instanceof Error ? error.message : String(error))
    }
  }
  return out
}
