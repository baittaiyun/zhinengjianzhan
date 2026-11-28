import { BrowserWindow, type NativeImage } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { htmlAttr, htmlElements, type HtmlElement } from '../../../src/utils/protoHtmlTree'
import { blockSpans } from './protoAssemble'

/** 原型页检查：渲染检查（离屏开窗）+ 静态一致性检查。问题按板块归集，交给「改一块」修。 */

export type Issue = { block: string; kind: string; detail: string }

export type ReviewBlock = { name: string; top: number; height: number; issues: { kind: string; width: number; detail: string }[] }
export type ReviewShot = { width: number; docHeight: number; image: NativeImage }
export type ReviewReport = { blocks: ReviewBlock[]; shots: ReviewShot[] }
export type PageCheckResult = { issues: Issue[]; report: ReviewReport }

type RawBlock = { name: string; top: number; height: number; bg: string; issues: { kind: string; detail: string }[] }
type RawReport = { width: number; docHeight: number; blocks: RawBlock[] }

const FAKE_IMG = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="100%" height="100%" fill="#ccd"/></svg>')}`
const HEAD_INJECT =
  '<style>::-webkit-scrollbar{display:none}*{animation:none!important;transition:none!important;scroll-behavior:auto!important}</style>' +
  '<script>window.alert=function(){};window.confirm=function(){return true};window.prompt=function(){return ""};document.querySelectorAll&&document.addEventListener("DOMContentLoaded",function(){document.querySelectorAll(".reveal").forEach(function(el){el.classList.add("is-in")})})</script>'
const LOAD_MS = 10_000
const RUN_MS = 20_000
const MAX_SHOT_HEIGHT = 8000

function renderable(html: string): string {
  const doc = html.replace(/\{\{[a-z0-9-]+\}\}/gi, FAKE_IMG)
  return /<head\b[^>]*>/i.test(doc) ? doc.replace(/<head\b[^>]*>/i, (m) => m + HEAD_INJECT) : HEAD_INJECT + doc
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function timeout<T>(job: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([job, sleep(ms).then(() => Promise.reject(new Error(`${what}超时`)))])
}

let pageGate: Promise<unknown> = Promise.resolve()

async function inPage<T>(html: string, width: number, run: (win: BrowserWindow) => Promise<T>, runMs = RUN_MS): Promise<T> {
  const runNext = pageGate.then(() => openPage(html, width, run, runMs), () => openPage(html, width, run, runMs))
  pageGate = runNext.then(
    () => undefined,
    () => undefined
  )
  return runNext
}

async function openPage<T>(html: string, width: number, run: (win: BrowserWindow) => Promise<T>, runMs: number): Promise<T> {
  const file = path.join(os.tmpdir(), `jz-proto-check-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.html`)
  fs.writeFileSync(file, renderable(html), 'utf-8')
  try {
    let lastError: unknown = null
    for (let attempt = 0; attempt < 3; attempt++) {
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
        await sleep(400)
        return await timeout(run(win), runMs, '检查页面')
      } catch (error) {
        lastError = error
        await sleep(300)
      } finally {
        if (!win.isDestroyed()) win.destroy()
      }
    }
    throw lastError
  } finally {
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
    const block = el.closest('section[data-block]')
    culprits.push({
      sel: name(el),
      block: block ? block.getAttribute('data-block') || '' : el.closest('header') ? 'header' : el.closest('footer') ? 'footer' : '',
      right: Math.round(r.right),
      html: el.outerHTML.replace(/\s+/g, ' ').slice(0, 160)
    })
    if (culprits.length >= 6) break
  }
  return { width, view, culprits }
})()`

type OverflowCulprit = { sel: string; block: string; right: number; html: string }
type OverflowHit = { width: number; view: number; culprits: OverflowCulprit[] }

/** 按这个宽度打开，整页比屏幕宽就返回撑宽的元素；不横滚或者没查成返回 null */
async function overflowAt(html: string, width: number): Promise<OverflowHit | null> {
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

const LINT_JS = String.raw`(() => {
  const W = innerWidth
  const mobile = W < 700
  document.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-in'))
  const vis = (el) => { const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity !== 0 }
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const tagOf = (el) => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '')
  const inMock = (el) => !!el.closest('[class*="mock"],[class*="screen"],[class*="window"],[class*="device"],[class*="browser"],[class*="dashboard"],[class*="ui-"],[class*="preview"],[class*="frame"]')
  const isLeafText = (el) => { if (!txt(el)) return false; for (const c of el.children) { const d = getComputedStyle(c).display; if (d !== 'inline' && d !== 'inline-block') return false } return true }
  const probe = (decl) => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;visibility:hidden;' + decl; document.body.appendChild(d); const v = getComputedStyle(d); const out = { top: parseFloat(v.paddingTop), fontSize: v.fontSize }; d.remove(); return out }
  const fsVars = {}
  for (const v of ['--fs-hero','--fs-h1','--fs-h2','--fs-h3','--fs-body','--fs-small','--fs-tag']) {
    const p = probe('padding-top:var(' + v + ',0px);font-size:var(' + v + ',0px)')
    const n = parseFloat(p.fontSize)
    if (n > 0) fsVars[v] = n
  }
  const fsList = Object.values(fsVars)
  const nearFs = (px) => fsList.some((v) => Math.abs(v - px) <= 0.5)
  const sectionSpace = probe('padding-top:var(--section-space,0px)').top
  const sectionTight = probe('padding-top:var(--section-space-tight,0px)').top
  const spaceOk = (n) => (sectionSpace > 0 && Math.abs(n - sectionSpace) <= 1) || (sectionTight > 0 && Math.abs(n - sectionTight) <= 1)
  const tops = [...document.querySelectorAll('main > section')]
  const blocks = []
  for (const sec of tops) {
    const r = sec.getBoundingClientRect()
    const name = sec.getAttribute('data-block') || ''
    if (!r.height) continue
    const issues = []
    const secCs = getComputedStyle(sec)
    const all = [...sec.querySelectorAll('*')].filter(vis)
    if (name && (sectionSpace > 0 || sectionTight > 0) && sec !== tops[0]) {
      const pt = parseFloat(secCs.paddingTop), pb = parseFloat(secCs.paddingBottom)
      if (!spaceOk(pt) || !spaceOk(pb)) {
        issues.push({ kind: 'sectionSpace', detail: '板块上下留白是 ' + Math.round(pt) + '/' + Math.round(pb) + 'px，样板允许 --section-space ' + Math.round(sectionSpace) + 'px 或 --section-space-tight ' + Math.round(sectionTight) + 'px' })
      }
    }
    const stray = new Set()
    for (const el of all.filter(isLeafText)) {
      const fs = parseFloat(getComputedStyle(el).fontSize)
      if (fs > 0 && fsList.length && !nearFs(fs)) stray.add(Math.round(fs * 10) / 10)
    }
    if (stray.size) issues.push({ kind: 'fontSize', detail: '有不在样板字号里的字号：' + [...stray].slice(0, 6).join('、') + 'px' })
    const hid = [...sec.querySelectorAll('*')].filter((el) => { const cs = getComputedStyle(el); return (cs.visibility === 'hidden' || +cs.opacity === 0) && txt(el) })
    if (hid.length) issues.push({ kind: 'hidden', detail: hid.length + ' 处元素带文字但看不见（opacity 0 或 visibility hidden），如「' + txt(hid[0]).slice(0, 12) + '」' })
    let top = Infinity, bottom = -Infinity
    for (const child of all) {
      const cs = getComputedStyle(child)
      if (cs.position === 'absolute' || cs.position === 'fixed') continue
      if (child.children.length && !txt(child) && !child.querySelector('img,svg,input,select,button,video,canvas')) continue
      const cr = child.getBoundingClientRect()
      if (!cr.width || !cr.height) continue
      if (child.children.length && cr.height > r.height - 4) continue
      top = Math.min(top, cr.top); bottom = Math.max(bottom, cr.bottom)
    }
    const content = top === Infinity ? 0 : Math.round(bottom - top)
    const gap = Math.round(r.height - content)
    if (!mobile && r.height > 420 && gap > 260) issues.push({ kind: 'blankArea', detail: '板块高 ' + Math.round(r.height) + 'px，内容只占 ' + content + 'px，上下空白合计 ' + gap + 'px' })
    if (!mobile) {
      for (const box of all) {
        const cs = getComputedStyle(box)
        const row = cs.display === 'grid' || (cs.display === 'flex' && !cs.flexDirection.startsWith('column'))
        if (!row) continue
        const kids = [...box.children].filter((k) => vis(k) && getComputedStyle(k).position !== 'absolute').map((k) => ({ k, r: k.getBoundingClientRect() })).filter((o) => o.r.width >= 160 && o.r.height >= 40)
        if (kids.length < 2) continue
        const sameRow = kids.every((o) => Math.abs(o.r.top - kids[0].r.top) < 12)
        if (!sameRow) continue
        const hs = kids.map((o) => o.r.height)
        const max = Math.max(...hs), min = Math.min(...hs)
        const short = kids[hs.indexOf(min)]
        if (max - min >= 160 && (max - min) / max >= 0.3 && (max - min) * short.r.width >= 40000) {
          issues.push({ kind: 'unevenColumns', detail: tagOf(box) + ' 里 ' + kids.length + ' 列，最高 ' + Math.round(max) + 'px、最矮 ' + Math.round(min) + 'px（' + tagOf(short.k) + '），矮列下方空白约 ' + Math.round(max - min) + 'px' })
          break
        }
      }
    }
    if (!mobile && !sec.querySelector('[class*="slider"],[class*="marquee"]')) {
      const rowItems = [...sec.querySelectorAll('[data-item],.s-card,.s-card-text')].filter(vis).map((el) => ({ el, r: el.getBoundingClientRect() })).filter((o) => o.r.width > 40)
      const rows = new Map()
      for (const o of rowItems) {
        const key = Math.round(o.r.top / 16)
        rows.set(key, (rows.get(key) || []).concat(o))
      }
      for (const group of rows.values()) {
        if (group.length < 2) continue
        const titles = group.map((o) => { const h = o.el.querySelector('h1,h2,h3,h4'); return h ? h.getBoundingClientRect().top : null }).filter((v) => v !== null)
        const medias = group.map((o) => { const m = o.el.querySelector('img,[class*="__img"],[class*="img"],[class*="pic"]'); return m ? m.getBoundingClientRect().bottom : null }).filter((v) => v !== null)
        if (titles.length >= 2 && Math.max(...titles) - Math.min(...titles) > 10) {
          issues.push({ kind: 'cardRowMisalign', detail: '同排 ' + group.length + ' 张卡标题差 ' + Math.round(Math.max(...titles) - Math.min(...titles)) + 'px，不在一条线上' })
          break
        }
        if (medias.length >= 2 && Math.max(...medias) - Math.min(...medias) > 14) {
          issues.push({ kind: 'cardRowMisalign', detail: '同排 ' + group.length + ' 张卡图底差 ' + Math.round(Math.max(...medias) - Math.min(...medias)) + 'px' })
          break
        }
      }
    }
    let clipped = 0
    for (const box of all) {
      const cs = getComputedStyle(box)
      const oy = cs.overflowY === 'hidden' || cs.overflowY === 'clip' || cs.overflow === 'hidden' || cs.overflow === 'clip'
      if (!oy || !txt(box)) continue
      if (inMock(box)) continue
      if (cs.webkitLineClamp && cs.webkitLineClamp !== 'none') continue
      if (cs.whiteSpace === 'nowrap' || cs.textOverflow === 'ellipsis') continue
      if (box.scrollHeight <= box.clientHeight + 6 || box.clientHeight < 24) continue
      if (box.querySelector('[class*="track"],[class*="slide"],[class*="swiper"],[class*="carousel"],[class*="marquee"]')) continue
      if (clipped < 2) issues.push({ kind: 'clippedText', detail: tagOf(box) + ' 高 ' + box.clientHeight + 'px，内容 ' + box.scrollHeight + 'px，被切掉 ' + (box.scrollHeight - box.clientHeight) + 'px；开头文字「' + txt(box).slice(0, 24) + '」' })
      clipped += 1
    }
    const leaves = all.filter(isLeafText).map((el) => ({ el, r: el.getBoundingClientRect() })).filter((o) => o.r.width > 4 && o.r.height > 4).sort((a, b) => a.r.top - b.r.top)
    let overlaps = 0
    for (let i = 0; i < leaves.length && overlaps < 2; i++) {
      for (let j = i + 1; j < leaves.length; j++) {
        const a = leaves[i], b = leaves[j]
        if (b.r.top >= a.r.bottom - 1) break
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue
        if (inMock(a.el) || inMock(b.el)) continue
        const ix = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
        const iy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
        if (ix <= 2 || iy <= 2) continue
        const minArea = Math.min(a.r.width * a.r.height, b.r.width * b.r.height)
        if (ix * iy < 16 || ix * iy / minArea < 0.15) continue
        issues.push({ kind: 'overlappingText', detail: '「' + txt(a.el).slice(0, 16) + '」和「' + txt(b.el).slice(0, 16) + '」重叠 ' + Math.round(ix) + '×' + Math.round(iy) + 'px' })
        overlaps += 1
        break
      }
    }
    // 空图位：块里没有任何图/媒体、几乎没字、尺寸够大，才算占图位（{{id}} 占位已换成假图，不算）
    let flats = 0
    for (const box of all) {
      if (flats >= 2) break
      if (/^(img|svg|canvas|video|picture|iframe|input|button|select|textarea|a|hr)$/i.test(box.tagName)) continue
      const br = box.getBoundingClientRect()
      if (br.width < 160 || br.height < 120) continue
      if (box.querySelector('img,svg,video,picture,canvas')) continue
      if (box.querySelector('h1,h2,h3,h4,h5,h6,p,ul,ol,li,form,table,article')) continue
      if (txt(box).length > 10) continue
      const cs = getComputedStyle(box)
      const bgImg = cs.backgroundImage
      const grad = /gradient\(/.test(bgImg) && !/url\(/.test(bgImg)
      const solid = bgImg === 'none' && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent'
      if (!grad && !solid) continue
      issues.push({ kind: 'flatImageSlot', detail: tagOf(box) + ' ' + Math.round(br.width) + '×' + Math.round(br.height) + 'px 只有' + (grad ? '渐变' : '纯色') + '，里面没有图也没有内容' })
      flats += 1
    }
    // 同图重复（占位假图不算）
    const bySrc = new Map()
    for (const im of sec.querySelectorAll('img')) {
      const src = im.currentSrc || im.getAttribute('src') || ''
      if (!src || src.startsWith('data:image/svg') || src.indexOf('{{') >= 0) continue
      const ir = im.getBoundingClientRect()
      if (ir.width < 100 || ir.height < 100) continue
      bySrc.set(src, (bySrc.get(src) || 0) + 1)
    }
    for (const [src, n] of bySrc) { if (n >= 2) { issues.push({ kind: 'duplicateImages', detail: '同一张图用了 ' + n + ' 次：' + src.slice(0, 60) }); break } }
    const dead = [...sec.querySelectorAll('a[href="#"],a[href^="javascript:"]')].filter((a) => !a.getAttribute('onclick') && !a.getAttribute('role') && !a.getAttribute('data-tab') && !a.closest('[data-item]'))
    if (dead.length) issues.push({ kind: 'deadLinks', detail: dead.length + ' 个链接 href 是 # 或 javascript:：' + dead.slice(0, 3).map((a) => '「' + txt(a).slice(0, 10) + '」').join('') })
    if (mobile) {
      const small = leaves.filter((o) => !inMock(o.el) && parseFloat(getComputedStyle(o.el).fontSize) < 12)
      if (small.length) issues.push({ kind: 'mobileSmallText', detail: small.length + ' 处文字小于 12px，如「' + txt(small[0].el).slice(0, 12) + '」' })
      const edge = leaves.filter((o) => o.r.left < 6 || o.r.right > W - 6)
      if (edge.length) issues.push({ kind: 'mobileEdgeText', detail: edge.length + ' 处文字贴边，如「' + txt(edge[0].el).slice(0, 12) + '」' })
      const tiny = [...sec.querySelectorAll('a,button')].filter((el) => vis(el) && txt(el)).map((el) => el.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0 && b.height < 32)
      if (tiny.length >= 2) issues.push({ kind: 'mobileTouchTarget', detail: tiny.length + ' 个按钮/链接高度不足 32px' })
    }
    let sq = null
    const itemW = [...sec.querySelectorAll('[data-item],.s-card,.s-card-text')].filter(vis).map((el) => el.getBoundingClientRect().width).filter((w) => w > 0).sort((a, b) => a - b)
    if (itemW.length >= 2) {
      const med = itemW[Math.floor(itemW.length / 2)]
      if (med < Math.max(80, W * 0.06)) sq = itemW.length + ' 个条目宽度只有 ' + Math.round(med) + 'px'
    }
    if (!sq) {
      const narrow = leaves.find((o) => o.r.width < 28 && txt(o.el).length >= 4 && o.r.height > parseFloat(getComputedStyle(o.el).fontSize) * 3)
      if (narrow) sq = '文字一字一行（元素 ' + tagOf(narrow.el) + '，前 12 字「' + txt(narrow.el).slice(0, 12) + '」）'
    }
    if (!sq) {
      const cs = getComputedStyle(sec)
      const flex = cs.display === 'flex' && cs.flexDirection !== 'column'
      if (cs.display === 'grid' || flex) {
        const kids = [...sec.children].filter((k) => {
          const kc = getComputedStyle(k)
          const kr = k.getBoundingClientRect()
          return vis(k) && kc.position !== 'absolute' && kc.position !== 'fixed' && kr.width > 0 && kr.height > 0
        })
        const inner = r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
        if (kids.length === 1 && inner > 0) {
          const share = kids[0].getBoundingClientRect().width / inner
          if (share < 0.6) sq = 'section 自己是 grid/flex，唯一子元素只占 ' + Math.round(share * 100) + '%'
        }
      }
    }
    if (sq) issues.push({ kind: 'squeezedContent', detail: sq })
    if (!mobile) {
      const hug = leaves.filter((o) => { const pos = getComputedStyle(o.el).position; return pos !== 'absolute' && pos !== 'fixed' && !inMock(o.el) && (o.r.left < 12 || o.r.right > W - 12) })
      if (hug.length >= 2) issues.push({ kind: 'edgeHug', detail: hug.length + ' 处文字贴边' })
    }
    const bg = secCs.backgroundImage === 'none' ? secCs.backgroundColor : 'image'
    blocks.push({ name, top: Math.round(r.top + scrollY), height: Math.round(r.height), bg, issues })
  }
  const lum = (c) => {
    const m = String(c).match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/)
    if (!m) return 1
    const chan = (n) => { const x = n / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4) }
    return 0.2126 * chan(+m[1]) + 0.7152 * chan(+m[2]) + 0.0722 * chan(+m[3])
  }
  const isDark = (c) => c && c !== 'image' && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)' && lum(c) < 0.25
  if (!mobile) {
    for (let i = 1; i < blocks.length; i++) {
      const a = blocks[i - 1], b = blocks[i]
      if (isDark(a.bg) && isDark(b.bg)) b.issues.push({ kind: 'sameBgNeighbor', detail: '和上一块「' + a.name + '」都是深色底' })
    }
  }
  return { width: W, docHeight: document.documentElement.scrollHeight, blocks }
})()`

async function reviewAt(html: string, width: number): Promise<{ raw: RawReport; shot: ReviewShot } | null> {
  try {
    let out: { raw: RawReport; shot: ReviewShot } | null = null
    await inPage(html, width, async (win) => {
      const raw = (await win.webContents.executeJavaScript(LINT_JS, true)) as RawReport
      const docHeight = Math.min(MAX_SHOT_HEIGHT, Math.max(400, raw.docHeight))
      win.setContentSize(width, docHeight)
      await sleep(500)
      const image = await win.webContents.capturePage()
      out = { raw, shot: { width, docHeight, image } }
      return true
    })
    return out
  } catch (error) {
    console.warn(`[proto] ${width} 宽回看没跑成`, error instanceof Error ? error.message : String(error))
    return null
  }
}

const PLACE_JS = String.raw`(() => {
  const vis = (el) => {
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false
    const r = el.getBoundingClientRect()
    return r.width > 2 && r.height > 2
  }
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const overlap = (a, b) => {
    const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left)
    const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
    if (ix <= 4 || iy <= 4) return 0
    return ix * iy
  }
  const covered = (el) => {
    let node = el
    while (node && node !== document.body) {
      const cs = getComputedStyle(node)
      const bg = cs.backgroundColor || ''
      const parts = bg.replace(/rgba?\(/, '').replace(')', '').split(',').map((item) => parseFloat(item))
      const alpha = parts.length === 4 ? parts[3] : parts.length === 3 ? 1 : 0
      if (alpha >= 0.6) return true
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return true
      node = node.parentElement
    }
    return false
  }
  const imgs = [...document.querySelectorAll('img')].filter((el) => vis(el) && !el.closest('header,nav')).map((el) => el.getBoundingClientRect()).filter((r) => r.width >= 80 && r.height >= 80)
  const issues = []
  let textHits = 0
  for (const el of document.querySelectorAll('p,h1,h2,h3,h4,li,span')) {
    if (textHits >= 3) break
    if (!vis(el) || el.closest('header,nav') || covered(el)) continue
    const label = txt(el)
    if (label.length < 8) continue
    const r = el.getBoundingClientRect()
    if (r.width < 48 || r.height < 14) continue
    for (const im of imgs) {
      if (overlap(r, im) / (r.width * r.height) < 0.35) continue
      issues.push('「' + label.slice(0, 18) + '」压在图片上')
      textHits += 1
      break
    }
  }
  let btnHits = 0
  for (const el of document.querySelectorAll('a,button')) {
    if (btnHits >= 2) break
    if (!vis(el) || el.closest('header,nav')) continue
    const r = el.getBoundingClientRect()
    if (r.width < 28 || r.height < 28 || r.width > 88 || r.height > 88) continue
    const ratio = r.width / r.height
    if (ratio < 0.75 || ratio > 1.35) continue
    for (const im of imgs) {
      if (overlap(r, im) / (r.width * r.height) < 0.4) continue
      issues.push('圆形按钮压住图片')
      btnHits += 1
      break
    }
  }
  const rows = new Map()
  for (const im of imgs) {
    if (im.width < 140 || im.height < 100) continue
    const key = Math.round(im.top / 24)
    const list = rows.get(key) || []
    list.push(im)
    rows.set(key, list)
  }
  const headings = [...document.querySelectorAll('h1,h2,h3,h4')].filter((el) => vis(el) && !el.closest('header,nav')).map((el) => ({ name: txt(el).slice(0, 12), r: el.getBoundingClientRect() })).filter((item) => item.name && item.r.width > 20)
  for (const group of rows.values()) {
    if (group.length < 2) continue
    const left = Math.min(...group.map((im) => im.left))
    const right = Math.max(...group.map((im) => im.right))
    const bottom = Math.max(...group.map((im) => im.bottom))
    let loose = 0
    for (const head of headings) {
      if (loose >= 2) break
      const cx = (head.r.left + head.r.right) / 2
      if (head.r.top < group[0].top + 20 || head.r.top > bottom + 280) continue
      if (cx < left - 8 || cx > right + 8) continue
      const under = group.some((im) => cx >= im.left - 8 && cx <= im.right + 8 && head.r.top >= im.top)
      if (under) continue
      issues.push('「' + head.name + '」不在自己的图下面')
      loose += 1
    }
    const underTitles = headings.filter((head) => group.some((im) => {
      const cx = (head.r.left + head.r.right) / 2
      return cx >= im.left - 8 && cx <= im.right + 8 && head.r.top >= im.bottom - 8 && head.r.top <= im.bottom + 280
    }))
    if (underTitles.length >= 2) {
      const tops = underTitles.map((head) => head.r.top)
      if (Math.max(...tops) - Math.min(...tops) > 16) issues.push('同一排 ' + underTitles.length + ' 张卡的标题不在一条线上')
    }
    break
  }
  return issues.slice(0, 6)
})()`

/** 打开这一页量位置：字压在图上、圆形按钮压住图、卡片标题不在自己的图下面。没量成返回空。 */
export async function placeNotes(html: string): Promise<string[]> {
  if (!html.includes('<')) return []
  try {
    const notes = await inPage(html, 1280, (win) => win.webContents.executeJavaScript(PLACE_JS, true) as Promise<string[]>)
    return Array.isArray(notes) ? notes.filter((item) => typeof item === 'string' && item).slice(0, 6) : []
  } catch (error) {
    console.warn('[proto] 位置没量成', error instanceof Error ? error.message : String(error))
    return []
  }
}

/** 1280 和 375 各渲染一次，按板块合并问题；没查成的宽度跳过。 */
export async function renderReview(html: string): Promise<ReviewReport> {
  const blocks = new Map<string, ReviewBlock>()
  const shots: ReviewShot[] = []
  for (const width of [1280, 375]) {
    const got = await reviewAt(html, width)
    if (!got) continue
    shots.push(got.shot)
    for (const row of got.raw.blocks) {
      const hit = blocks.get(row.name) || { name: row.name, top: row.top, height: row.height, issues: [] }
      if (width === 1280) {
        hit.top = row.top
        hit.height = row.height
      }
      for (const issue of row.issues) hit.issues.push({ ...issue, width })
      blocks.set(row.name, hit)
    }
  }
  return { blocks: [...blocks.values()], shots }
}

/** 截出一个板块在某宽度下的图（上下各留 24px），缩到不超过 maxWidth，JPEG data URL；没有则空串 */
export function blockShot(report: ReviewReport, width: number, block: { top: number; height: number }, maxWidth = 1000): string {
  const shot = report.shots.find((s) => s.width === width)
  if (!shot) return ''
  const size = shot.image.getSize()
  const scale = size.width / width
  const y = Math.max(0, Math.round((block.top - 24) * scale))
  const h = Math.min(size.height - y, Math.round((block.height + 48) * scale))
  if (h < 40) return ''
  let img = shot.image.crop({ x: 0, y, width: size.width, height: h })
  if (img.getSize().width > maxWidth) img = img.resize({ width: maxWidth })
  return `data:image/jpeg;base64,${img.toJPEG(72).toString('base64')}`
}

export function issueLines(block: ReviewBlock): string[] {
  return block.issues.map((issue) => `- [${issue.width}px] ${issue.detail}`)
}

const NAMED_COLOR = /\b(red|blue|green|yellow|orange|purple|pink|brown|black|white|gray|grey|gold|silver|cyan|magenta|teal|navy|olive|maroon|lime|aqua|fuchsia|coral|crimson|indigo|violet|salmon|khaki|beige|ivory|tan|plum|orchid|tomato|turquoise|skyblue|steelblue|royalblue|forestgreen|seagreen|darkgreen|darkblue|darkred|lightblue|lightgreen|lightgray|darkgray|whitesmoke|snow|aliceblue|antiquewhite|azure|bisque|blanchedalmond|burlywood|cadetblue|chartreuse|chocolate|cornflowerblue|cornsilk|darkcyan|darkgoldenrod|darkkhaki|darkmagenta|darkolivegreen|darkorange|darkorchid|darksalmon|darkseagreen|darkslateblue|darkslategray|darkturquoise|darkviolet|deeppink|deepskyblue|dimgray|dodgerblue|firebrick|floralwhite|gainsboro|ghostwhite|greenyellow|honeydew|hotpink|indianred|lavender|lavenderblush|lawngreen|lemonchiffon|lightcoral|lightcyan|lightgoldenrodyellow|lightpink|lightsalmon|lightseagreen|lightskyblue|lightslategray|lightsteelblue|lightyellow|linen|mediumaquamarine|mediumblue|mediumorchid|mediumpurple|mediumseagreen|mediumslateblue|mediumspringgreen|mediumturquoise|mediumvioletred|midnightblue|mintcream|mistyrose|moccasin|navajowhite|oldlace|olivedrab|orangered|palegoldenrod|palegreen|paleturquoise|palevioletred|papayawhip|peachpuff|peru|powderblue|rebeccapurple|rosybrown|saddlebrown|sandybrown|sienna|slateblue|slategray|springgreen|thistle|wheat|yellowgreen)\b/i

const ALLOWED_BG_VARS = /^var\(--(bg|surface|card|fg|primary|primary-hover|on-primary|secondary|accent|muted|border|surface-dark|surface-dark-elevated)\)$/

function isSectionSpaceValue(val: string): boolean {
  return /^var\(--section-space(-tight)?\)$/.test(val.trim())
}

/** 板块上下留白只允许两档变量。margin 仍然不允许。 */
function badSectionSpace(prop: string, val: string): boolean {
  if (/^margin(-top|-bottom|-block)?$/.test(prop)) return true
  if (/^(padding-top|padding-bottom|padding-block|padding)$/.test(prop)) return !isSectionSpaceValue(val)
  return false
}

/** 静态一致性：板块自己 <style> 里的规则。只报，不改。 */
export function staticBlockIssues(sectionsHtml: string, kitClasses: string[]): Issue[] {
  const issues: Issue[] = []
  const kitSet = new Set(kitClasses)
  for (const span of blockSpans(sectionsHtml)) {
    const part = sectionsHtml.slice(span.start, span.end)
    const name = span.name || '（无名）'
    const styleBodies = [...part.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1])
    for (const css of styleBodies) {
      for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
        const sel = m[1].trim()
        const body = m[2]
        if (!sel || sel.startsWith('from') || sel.startsWith('to') || /^\d+%$/.test(sel)) continue
        if (kitSet.size && [...sel.matchAll(/\.(s-[a-z0-9-]+)/gi)].some((hit) => kitSet.has(hit[1]))) {
          issues.push({ block: name, kind: 'kitOverride', detail: `选择器改写了样板 class：${sel.slice(0, 80)}` })
          continue
        }
        if (!sel.split(',').every((s) => s.trim().startsWith(`[data-block="${name}"]`))) {
          issues.push({ block: name, kind: 'unscoped', detail: `选择器没以 [data-block="${name}"] 开头：${sel.slice(0, 80)}` })
        }
        for (const decl of body.split(';')) {
          const [propRaw, valRaw] = decl.split(':')
          const prop = (propRaw || '').trim().toLowerCase()
          const val = (valRaw || '').trim()
          if (!prop || !val) continue
          const noVar = val.replace(/var\([^)]*\)/g, '')
          if (/#[0-9a-f]{3,8}\b|(?:rgb|hsl|oklch|lab|lch|color)\s*\(|color-mix\s*\(/i.test(noVar) || (NAMED_COLOR.test(noVar) && /\b(color|background|border|fill|stroke|outline|box-shadow|text-shadow)\b/.test(prop))) {
            if (prop.includes('color') || prop.includes('background') || prop.includes('border') || prop.includes('shadow') || prop === 'fill' || prop === 'stroke' || prop === 'outline') {
              issues.push({ block: name, kind: 'hardColor', detail: `${prop}: ${val.slice(0, 60)} 写了颜色，要用颜色变量` })
            }
          }
          if (prop === 'font-size' && !/var\(--fs-/.test(val)) {
            issues.push({ block: name, kind: 'hardFont', detail: `font-size: ${val.slice(0, 40)} 没用 var(--fs-*)` })
          }
          if (/border(-[a-z]+)?-radius/.test(prop) && !/var\(--radius|^0$|50%/.test(val)) {
            issues.push({ block: name, kind: 'hardRadius', detail: `${prop}: ${val.slice(0, 40)} 没用 var(--radius…)` })
          }
          if (sel === `[data-block="${name}"]` && badSectionSpace(prop, val)) {
            issues.push({ block: name, kind: 'sectionPadding', detail: `section 自己写了 ${prop}: ${val.slice(0, 40)}，上下留白只能是 var(--section-space) 或 var(--section-space-tight)` })
          }
        }
      }
      if (/@keyframes|\banimation(-[a-z]+)?\s*:|opacity\s*:\s*0(?:\.0+)?\b/.test(css)) {
        issues.push({ block: name, kind: 'selfAnimation', detail: '板块自己写了 @keyframes / animation / opacity:0' })
      }
    }
    if (/<script\b[^>]*>[\s\S]*?(IntersectionObserver|addEventListener\s*\(\s*['"]scroll|onscroll)/i.test(part)) {
      issues.push({ block: name, kind: 'selfAnimation', detail: '板块脚本里用了 IntersectionObserver / 滚动监听，进场由程序统一加' })
    }
    // section 上写死的底色（非允许变量）
    const openTag = part.match(/^<section\b[^>]*>/i)?.[0] || ''
    const styleAttr = openTag.match(/\sstyle\s*=\s*["']([^"']*)["']/i)?.[1] || ''
    for (const decl of styleAttr.split(';')) {
      const [propRaw, valRaw] = decl.split(':')
      const prop = (propRaw || '').trim().toLowerCase()
      const val = (valRaw || '').trim()
      if (!prop || !val) continue
      if (prop === 'background' || prop === 'background-color') {
        if (!ALLOWED_BG_VARS.test(val)) issues.push({ block: name, kind: 'hardColor', detail: `section 底色 ${prop}: ${val.slice(0, 60)} 不是允许的颜色变量` })
      }
      if (badSectionSpace(prop, val)) {
        issues.push({ block: name, kind: 'sectionPadding', detail: `section 自己写了 ${prop}: ${val.slice(0, 40)}，上下留白只能是 var(--section-space) 或 var(--section-space-tight)` })
      }
    }
  }
  // 板块外的 <style>（程序兜底：删掉并记一条页级问题，由调用方处理）
  return issues
}

/** 整页 HTML 里不在任何 section 里的 <style>（kit 的 data-jz-kit、reveal 除外）：删掉并记一条页级问题 */
export function dropStrayStyles(html: string): { html: string; dropped: number } {
  const without = html.replace(/<style\b(?![^>]*\bdata-jz-kit\b)[^>]*>[\s\S]*?<\/style>/gi, (m, offset: number) => {
    const before = html.slice(0, offset)
    const opens = (before.match(/<section\b/gi) || []).length
    const closes = (before.match(/<\/section>/gi) || []).length
    return opens > closes ? m : ''
  })
  return { html: without, dropped: (html.match(/<style\b/gi) || []).length - (without.match(/<style\b/gi) || []).length }
}

/** 设计稿里 `### 名字` 的板块名 */
export function draftBlockNames(draft: string): string[] {
  const names: string[] = []
  for (const m of draft.matchAll(/^###\s*([a-z0-9-]+)/gim)) names.push(m[1])
  return [...new Set(names)]
}

/** 设计稿里某个 `### name` 到下一个 `###` 的段落文本 */
export function draftBlockText(draft: string, name: string): string {
  const re = new RegExp(`^###\\s*${name}\\b`, 'im')
  const hit = re.exec(draft)
  if (!hit) return ''
  const rest = draft.slice(hit.index)
  const next = rest.slice(4).search(/^###\s/m)
  return next < 0 ? rest : rest.slice(0, next + 4)
}

/** 渲染 + 静态 + 设计稿对照，合并成 Issue 列表（附带截图数据供改块用） */
export async function checkPage(
  html: string,
  opts: { sectionsHtml: string; kitClasses: string[]; draft?: string }
): Promise<PageCheckResult> {
  const cleaned = dropStrayStyles(html)
  const issues: Issue[] = []
  if (cleaned.dropped) issues.push({ block: '', kind: 'strayStyle', detail: `板块外交了 ${cleaned.dropped} 个 <style>，程序已去掉` })
  issues.push(...staticBlockIssues(opts.sectionsHtml, opts.kitClasses))
  const report = await renderReview(cleaned.html)
  for (const block of report.blocks) {
    for (const issue of block.issues) issues.push({ block: block.name, kind: issue.kind, detail: `[${issue.width}px] ${issue.detail}` })
  }
  for (const width of [375, 768, 1024]) {
    const hit = await overflowAt(cleaned.html, width)
    if (!hit) continue
    for (const culprit of hit.culprits) {
      issues.push({ block: culprit.block, kind: 'overflow', detail: `${width} 宽横向溢出：${culprit.sel} 右边到 ${culprit.right}px` })
    }
  }
  const draftNames = draftBlockNames(opts.draft || '')
  if (draftNames.length) {
    const have = new Set(blockSpans(opts.sectionsHtml).map((s) => s.name))
    for (const name of draftNames) {
      if (!have.has(name)) issues.push({ block: name, kind: 'missingBlock', detail: `设计稿里的「${name}」这一块没交` })
    }
    const extra = [...have].filter((name) => name && !draftNames.includes(name))
    if (extra.length) console.log('[proto] 页里多出的板块（设计稿没有）：', extra.join('、'))
  }
  return { issues, report }
}

function plainText(part: string): string {
  return part
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 每块 `[名字] 纯文字` 拼一段，给要与不要核对用 */
export function pageTextByBlock(sectionsHtml: string): string {
  return blockSpans(sectionsHtml)
    .map((span) => `[${span.name || '未命名'}] ${plainText(sectionsHtml.slice(span.start, span.end)).slice(0, 1500)}`)
    .join('\n')
    .slice(0, 12_000)
}

type HardCut = { tag: string; id: string; className: string; text: string }

const PURGE_JS = String.raw`(() => {
  const vis = (el) => {
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false
    const r = el.getBoundingClientRect()
    return r.width > 2 && r.height > 2
  }
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const overlap = (a, b) => {
    const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left)
    const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
    if (ix <= 4 || iy <= 4) return 0
    return ix * iy
  }
  const covered = (el) => {
    let node = el
    while (node && node !== document.body) {
      const cs = getComputedStyle(node)
      const bg = cs.backgroundColor || ''
      const parts = bg.replace(/rgba?\(/, '').replace(')', '').split(',').map((item) => parseFloat(item))
      const alpha = parts.length === 4 ? parts[3] : parts.length === 3 ? 1 : 0
      if (alpha >= 0.6) return true
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return true
      node = node.parentElement
    }
    return false
  }
  const cuts = []
  const seen = new Set()
  const add = (el) => {
    if (!el || el.closest('.jz-float') || el.closest('header,nav')) return
    const tag = el.tagName.toLowerCase()
    if (/^(body|html|main|section|header|footer|nav|script|style)$/.test(tag)) return
    const id = el.id || ''
    const className = el.getAttribute('class') || ''
    const text = txt(el).slice(0, 24)
    if (!id && !className && text.length < 2) return
    const key = tag + '|' + id + '|' + className + '|' + text
    if (seen.has(key)) return
    seen.add(key)
    cuts.push({ tag, id, className, text })
  }
  for (const el of document.querySelectorAll('a,button,div,span,i')) {
    if (!vis(el) || el.closest('.jz-float') || el.closest('header,nav')) continue
    const cs = getComputedStyle(el)
    if (cs.position !== 'fixed' && cs.position !== 'sticky') continue
    const r = el.getBoundingClientRect()
    if (r.width < 16 || r.height < 16 || r.width > 96 || r.height > 96) continue
    if (r.right < innerWidth - 160) continue
    if (r.bottom < innerHeight - 240) continue
    add(el)
  }
  const imgs = [...document.querySelectorAll('img')].filter((el) => vis(el) && !el.closest('header,nav')).map((el) => el.getBoundingClientRect()).filter((r) => r.width >= 80 && r.height >= 80)
  for (const el of document.querySelectorAll('a,button')) {
    if (!vis(el) || el.closest('.jz-float') || el.closest('header,nav')) continue
    const r = el.getBoundingClientRect()
    if (r.width < 28 || r.height < 28 || r.width > 88 || r.height > 88) continue
    const ratio = r.width / r.height
    if (ratio < 0.75 || ratio > 1.35) continue
    for (const im of imgs) {
      if (overlap(r, im) / (r.width * r.height) < 0.4) continue
      add(el)
      break
    }
  }
  let textHits = 0
  for (const el of document.querySelectorAll('p,h1,h2,h3,h4,li,span')) {
    if (textHits >= 6) break
    if (!vis(el) || el.closest('.jz-float') || el.closest('header,nav') || covered(el)) continue
    const label = txt(el)
    if (label.length < 8) continue
    const r = el.getBoundingClientRect()
    if (r.width < 48 || r.height < 14) continue
    for (const im of imgs) {
      if (overlap(r, im) / (r.width * r.height) < 0.35) continue
      add(el)
      textHits += 1
      break
    }
  }
  return cuts
})()`

function classMatches(actual: string, expected: string): boolean {
  if (!expected) return true
  const have = actual.split(/\s+/).filter(Boolean)
  return expected.split(/\s+/).filter(Boolean).every((name) => have.includes(name))
}

function removeCuts(html: string, cuts: HardCut[]): string {
  const elements = htmlElements(html)
  const dropped = new Set<HtmlElement>()
  for (const cut of cuts) {
    const hit = elements.find((el) => {
      if (dropped.has(el) || el.name !== cut.tag) return false
      if (el.closeEnd - el.start > 4000 || el.closeEnd <= el.start) return false
      if (cut.id && (htmlAttr(el, 'id') || '') !== cut.id) return false
      if (!classMatches(htmlAttr(el, 'class') || '', cut.className)) return false
      if (cut.text) {
        const inner = html.slice(el.openEnd, el.closeStart).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
        if (!inner.includes(cut.text.slice(0, 12))) return false
      }
      return true
    })
    if (hit) dropped.add(hit)
  }
  let out = html
  for (const el of [...dropped].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, el.start) + out.slice(el.closeEnd)
  }
  return out
}

const HARD_SWEEP = String.raw`<script data-jz-hard-sweep>(function(){if(window.__jzHardSweep)return;window.__jzHardSweep=1;var n=0;function vis(el){var cs=getComputedStyle(el);if(cs.display==="none"||cs.visibility==="hidden"||Number(cs.opacity)===0)return false;var r=el.getBoundingClientRect();return r.width>2&&r.height>2}function txt(el){return(el.textContent||"").replace(/\s+/g," ").trim()}function overlap(a,b){var ix=Math.min(a.right,b.right)-Math.max(a.left,b.left);var iy=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);if(ix<=4||iy<=4)return 0;return ix*iy}function covered(el){var node=el;while(node&&node!==document.body){var cs=getComputedStyle(node);var bg=cs.backgroundColor||"";var parts=bg.replace(/rgba?\(/,"").replace(")","").split(",").map(parseFloat);var alpha=parts.length===4?parts[3]:parts.length===3?1:0;if(alpha>=0.6)return true;if(cs.backgroundImage&&cs.backgroundImage!=="none")return true;node=node.parentElement}return false}function once(){if(n>=24)return;var imgs=[].slice.call(document.querySelectorAll("img")).filter(function(el){return vis(el)&&!el.closest("header,nav")}).map(function(el){return el.getBoundingClientRect()}).filter(function(r){return r.width>=80&&r.height>=80});var kill=[];[].slice.call(document.querySelectorAll("a,button,div,span,i")).forEach(function(el){if(!vis(el)||el.closest(".jz-float")||el.closest("header,nav"))return;var cs=getComputedStyle(el);if(cs.position!=="fixed"&&cs.position!=="sticky")return;var r=el.getBoundingClientRect();if(r.width<16||r.height<16||r.width>96||r.height>96)return;if(r.right<innerWidth-160)return;if(r.bottom<innerHeight-240)return;kill.push(el)});[].slice.call(document.querySelectorAll("a,button")).forEach(function(el){if(!vis(el)||el.closest(".jz-float")||el.closest("header,nav"))return;var r=el.getBoundingClientRect();if(r.width<28||r.height<28||r.width>88||r.height>88)return;var ratio=r.width/r.height;if(ratio<0.75||ratio>1.35)return;for(var i=0;i<imgs.length;i++){if(overlap(r,imgs[i])/(r.width*r.height)>=0.4){kill.push(el);break}}});var textHits=0;[].slice.call(document.querySelectorAll("p,h1,h2,h3,h4,li,span")).forEach(function(el){if(textHits>=6)return;if(!vis(el)||el.closest(".jz-float")||el.closest("header,nav")||covered(el))return;var label=txt(el);if(label.length<8)return;var r=el.getBoundingClientRect();if(r.width<48||r.height<14)return;for(var i=0;i<imgs.length;i++){if(overlap(r,imgs[i])/(r.width*r.height)>=0.35){kill.push(el);textHits++;break}}});var seen=[];kill.forEach(function(el){if(seen.indexOf(el)>=0||!el.parentNode)return;seen.push(el);el.parentNode.removeChild(el);n++})}function tick(){try{once()}catch(e){}}if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",tick);window.addEventListener("load",tick);tick();[400,1200,2500,5000,9000,14000].forEach(function(ms){setTimeout(tick,ms)});var mo=new MutationObserver(function(){tick()});if(document.documentElement)mo.observe(document.documentElement,{childList:true,subtree:true});setTimeout(function(){mo.disconnect()},20000)})()</script>`

export function appendHardSweep(html: string): string {
  if (html.includes('data-jz-hard-sweep')) return html
  const at = html.search(/<\/body>/i)
  return at < 0 ? html + HARD_SWEEP : html.slice(0, at) + HARD_SWEEP + html.slice(at)
}

/** 打开页面量一次。字压在图上、圆形按钮压住图、右下角多出来的返回顶部，查到就删，再查，直到没有。 */
export async function purgeUntilClean(html: string): Promise<string> {
  if (!html.includes('<')) return html
  let current = html
  for (let round = 0; round < 6; round += 1) {
    let cuts: HardCut[] = []
    try {
      const found = await inPage(current, 1280, async (win) => {
        await sleep(700)
        return (await win.webContents.executeJavaScript(PURGE_JS, true)) as HardCut[]
      })
      cuts = Array.isArray(found) ? found.filter((item) => item && typeof item.tag === 'string') : []
    } catch (error) {
      console.warn('[proto] 硬检查没量成', error instanceof Error ? error.message : String(error))
      break
    }
    if (!cuts.length) break
    const next = removeCuts(current, cuts)
    if (next === current) break
    console.log('[proto] 检查还在，删掉', cuts.length)
    current = next
  }
  return appendHardSweep(current)
}
