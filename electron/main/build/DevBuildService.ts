import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { listHardcodedChinese } from '../agent/copy-detect'
import { guardWritePath } from '../agent/flow-guard'
import { readLocalSite, readPrototypePages, writePrototypePages, type PrototypePageRecord } from '../agent/buildSession'
import { englishPageFile } from '../../../src/utils/protoLinkGate'
import { navFileByName, pageLinkProblems } from '../../../src/utils/protoNav'
import { hasMarks, markProblems } from '../../../src/utils/protoMarks'
import { repairSealedWorkspace } from '../workspace/fs-safe'
import { emitDevWork } from './devWork'

export type DevBuildResult = {
  files: string[]
  /** 抄进站点的页里仍含写死中文的清单，供开发盘点核对。 */
  hardcoded: { page: string; words: string[] }[]
  /** 原型改过、被重新覆盖的开发站文件；旧文件在 backupDir 里。 */
  replaced: string[]
  backupDir: string
}

type WriteResult = { ok: true } | { ok: false; reason: string }

function status(coding: boolean, file: string, files: string[], note: string): void {
  emitDevWork({ coding, file, files: [...files], note })
}

function fileOf(href: string): string {
  return decodeURIComponent(href.split('/').pop()?.split(/[?#]/)[0] || '').trim().toLowerCase()
}

/** 原型文件名 → 后端方法名。PHP 方法名不能带横杠，换成下划线（product-detail → product_detail）。 */
export function actionOfFile(file: string): string {
  return file.replace(/\.html$/i, '').replace(/-/g, '_')
}

/** jzcms 地址：首页 /，搜索 /search，其余每页是一个栏目 /栏目标识（文件名，- 换成 _） */
function pageUrl(page: PrototypePageRecord, file: string): string {
  if (file === 'index.html') return '/'
  if (/搜索/.test(page.name)) return '/search'
  return `/${actionOfFile(file)}`
}

function pageFile(page: PrototypePageRecord, routes: Map<string, string>): string {
  const named = englishPageFile(page.file || '', page.name)
  if (page.file && named) return named
  if (page.name.trim() === '首页') return 'index.html'
  const file = fileOf(routes.get(page.name.trim()) || '')
  if (!englishPageFile(file)) throw new Error(`「${page.name}」的原型链接没有英文文件名`)
  return file
}

function rewritePageLinks(html: string, urls: Map<string, string>): string {
  return html.replace(/(\s)(href|action)="([^"]+)"/g, (all, space: string, attr: string, href: string) => {
    const file = fileOf(href)
    const url = urls.get(file)
    if (!url) return all
    const hash = attr === 'href' && href.includes('#') ? href.slice(href.indexOf('#')) : ''
    return `${space}${attr}="${url}${hash}"`
  })
}

/** 每页从哪一版原型抄来：原型内容的 md5。原型改了才重新覆盖这一页。 */
const COPY_MANIFEST = 'runtime/jz-dev-copy.json'
type CopyManifest = Record<string, { proto: string; written: string }>

function md5(text: string): string {
  return crypto.createHash('md5').update(text).digest('hex')
}

function readCopyManifest(root: string): CopyManifest {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(root, COPY_MANIFEST), 'utf8'))
    return data && typeof data === 'object' ? (data as CopyManifest) : {}
  } catch {
    return {}
  }
}

function writeCopyManifest(root: string, manifest: CopyManifest): void {
  const file = path.join(root, COPY_MANIFEST)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
}

function backupFile(root: string, rel: string, dir: string, saved: string[]): void {
  const from = path.join(root, rel)
  if (!fs.existsSync(from) || saved.includes(rel)) return
  const to = path.join(root, dir, rel)
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.copyFileSync(from, to)
  saved.push(rel)
}

const CLASS_SKIP = new Set(['pagination', 'disabled', 'active'])

function classesOf(html: string): Set<string> {
  const set = new Set<string>()
  for (const m of html.matchAll(/class\s*=\s*"([^"]*)"/gi)) {
    for (const word of m[1].replace(/\{[^}]*\}/g, ' ').split(/\s+/)) {
      if (/^[A-Za-z_][\w-]*$/.test(word)) set.add(word)
    }
  }
  return set
}

/** 模板里原型没有的 class：开发只换文字和循环，不动 class，动了就按原型重抄这一页。 */
export function classesOffProto(root: string, rel: string, protoHtml: string, asset: string): string[] {
  const full = path.join(root, rel)
  if (!fs.existsSync(full)) return []
  const known = classesOf(pullImages(splitAssets(protoHtml).html, asset, []))
  for (const common of ['site_header', 'site_footer']) {
    for (const cls of classesOf(commonBlock(root, `application/index/view/jz/common/${common}.html`))) known.add(cls)
  }
  return [...classesOf(fs.readFileSync(full, 'utf8'))].filter((cls) => !known.has(cls) && !CLASS_SKIP.has(cls))
}

function isDefaultView(file: string): boolean {
  return fs.readFileSync(file, 'utf8').includes("{:__('Member center')}")
}

function splitAssets(html: string): { html: string; css: string; js: string } {
  const cssParts: string[] = []
  const jsParts: string[] = []
  let next = html.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_all, inner: string) => {
    const text = String(inner).trim()
    if (text) cssParts.push(text)
    return ''
  })
  next = next.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (all, attrs: string, inner: string) => {
    if (/\bsrc\s*=/i.test(attrs)) return all
    if (/\btype\s*=\s*['"][^'"]*(?:json|importmap)['"]/i.test(attrs)) return all
    const text = String(inner).trim()
    if (text) jsParts.push(text)
    return ''
  })
  return { html: next, css: cssParts.join('\n\n'), js: jsParts.join('\n\n') }
}

function callAssets(html: string, cssHref: string, jsSrc: string): string {
  let next = html
  if (cssHref) {
    const link = `<link rel="stylesheet" href="${cssHref}">`
    next = next.includes('</head>') ? next.replace('</head>', `${link}</head>`) : `${link}${next}`
  }
  if (jsSrc) {
    const tag = `<script src="${jsSrc}"></script>`
    next = next.includes('</body>') ? next.replace('</body>', `${tag}</body>`) : `${next}${tag}`
  }
  return formatHtml(next)
}

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'])

function formatHtml(source: string): string {
  const raw = source.replace(/\r\n/g, '\n').trim()
  const parts = raw.match(/<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|<\/?[a-zA-Z][\s\S]*?>|[^<]+/g) || []
  const lines: string[] = []
  let depth = 0
  for (const part of parts) {
    if (part.startsWith('<!--')) {
      lines.push(`${'  '.repeat(depth)}${part.trim()}`)
      continue
    }
    if (/^<!DOCTYPE/i.test(part)) {
      lines.push(part.trim())
      continue
    }
    if (part.startsWith('</')) {
      depth = Math.max(0, depth - 1)
      lines.push(`${'  '.repeat(depth)}${part.trim()}`)
      continue
    }
    if (part.startsWith('<')) {
      const name = (part.match(/^<([a-zA-Z0-9:-]+)/) || [])[1]?.toLowerCase() || ''
      const self = VOID_TAGS.has(name) || /\/>$/.test(part.trim())
      lines.push(`${'  '.repeat(depth)}${part.trim()}`)
      if (!self) depth += 1
      continue
    }
    const text = part.replace(/\s+/g, ' ').trim()
    if (text) lines.push(`${'  '.repeat(depth)}${text}`)
  }
  return `${lines.join('\n')}\n`
}

function imageExt(mime: string): string {
  const kind = mime.toLowerCase()
  if (kind === 'jpeg' || kind === 'jpg') return 'jpg'
  if (kind === 'svg+xml') return 'svg'
  if (kind === 'png' || kind === 'gif' || kind === 'webp') return kind
  return 'img'
}

function pullImages(text: string, asset: string, images: { rel: string; bytes: Buffer }[]): string {
  if (!text || !text.includes('data:image/')) return text
  const next = text.replace(/data:image\/svg\+xml;(?:utf8|charset=utf-8),([\s\S]*?<\/svg>)/gi, (_all, body: string) => {
    let svg = String(body)
    try {
      svg = decodeURIComponent(svg)
    } catch {
      /* 保持原文 */
    }
    const rel = `public/uploads/${asset}/${images.length + 1}.svg`
    images.push({ rel, bytes: Buffer.from(svg, 'utf8') })
    return `/${rel.slice('public/'.length)}`
  })
  return next.replace(/data:image\/([a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)/g, (_all, mime: string, b64: string) => {
    const bytes = Buffer.from(String(b64).replace(/\s/g, ''), 'base64')
    if (!bytes.length) return _all
    const rel = `public/uploads/${asset}/${images.length + 1}.${imageExt(String(mime))}`
    images.push({ rel, bytes })
    return `/${rel.slice('public/'.length)}`
  })
}

function writeBytes(root: string, rel: string, bytes: Buffer, files: string[]): WriteResult {
  const guard = guardWritePath(rel)
  if (!guard.ok) return { ok: false, reason: `${rel}：${guard.message}` }
  const file = path.resolve(root, rel)
  const prefix = root.endsWith(path.sep) ? root : root + path.sep
  if (file !== root && !file.startsWith(prefix)) return { ok: false, reason: `${rel}：路径越过站点目录` }
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, bytes)
  } catch (error) {
    const message = error instanceof Error ? error.message : '无法写入'
    return { ok: false, reason: `${rel}：${message}` }
  }
  if (!files.includes(rel)) files.push(rel)
  status(true, rel, files, '开发中')
  return { ok: true }
}

function writeFile(root: string, rel: string, content: string, files: string[]): WriteResult {
  const guard = guardWritePath(rel)
  if (!guard.ok) return { ok: false, reason: `${rel}：${guard.message}` }
  const file = path.resolve(root, rel)
  const prefix = root.endsWith(path.sep) ? root : root + path.sep
  if (file !== root && !file.startsWith(prefix)) return { ok: false, reason: `${rel}：路径越过站点目录` }
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, content, 'utf-8')
  } catch (error) {
    const message = error instanceof Error ? error.message : '无法写入'
    return { ok: false, reason: `${rel}：${message}` }
  }
  if (!files.includes(rel)) files.push(rel)
  status(true, rel, files, '开发中')
  return { ok: true }
}

function orderPages(pages: PrototypePageRecord[]): PrototypePageRecord[] {
  return [...pages.filter((page) => page.name === '首页'), ...pages.filter((page) => page.name !== '首页')]
}

function normBlock(html: string): string {
  return html
    .replace(/\s+data-jz-edit-id="[^"]*"/g, '')
    .replace(/<(circle|path|line|polyline|rect|ellipse|polygon|use)\b([^>]*)>\s*<\/\1>/gi, '<$1$2/>')
    .replace(/\s+/g, ' ')
    .trim()
}

function pickBlock(html: string, tag: string): string {
  const found = html.match(new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}>`, 'i'))
  return found ? found[0] : ''
}

function sharedBlock(pages: { html: string }[], tag: string): string {
  const counts = new Map<string, { n: number; raw: string }>()
  for (const page of pages) {
    const raw = pickBlock(page.html, tag)
    if (!raw) continue
    const key = normBlock(raw)
    const row = counts.get(key)
    const clean = raw.includes('data-jz-edit-id') ? row?.raw || '' : raw
    counts.set(key, { n: (row?.n || 0) + 1, raw: clean || row?.raw || raw })
  }
  let best: { n: number; raw: string } | null = null
  for (const row of counts.values()) {
    if (row.n >= 2 && (!best || row.n > best.n)) best = row
  }
  return best?.raw || ''
}

function replaceBlock(html: string, tag: string, expected: string, include: string): string {
  const raw = pickBlock(html, tag)
  if (!raw || normBlock(raw) !== normBlock(expected)) return html
  return html.replace(raw, include)
}

function commonBlock(root: string, rel: string): string {
  const file = path.join(root, rel)
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : ''
}

function splitSharedChrome(root: string, rels: string[], files: string[], backup: (rel: string) => void): void {
  const pages = rels
    .map((rel) => ({ rel, html: fs.readFileSync(path.join(root, rel), 'utf8') }))
    .filter((page) => page.html.includes('<'))
  const headerRel = 'application/index/view/jz/common/site_header.html'
  const footerRel = 'application/index/view/jz/common/site_footer.html'
  const freshHeader = sharedBlock(pages, 'header')
  const freshFooter = sharedBlock(pages, 'footer')
  // 只重抄了一页时凑不出公共块，按已有的公共头尾去换
  const header = freshHeader || commonBlock(root, headerRel)
  const footer = freshFooter || commonBlock(root, footerRel)
  if (freshHeader && normBlock(freshHeader) !== normBlock(commonBlock(root, headerRel))) {
    backup(headerRel)
    const result = writeFile(root, headerRel, `${freshHeader}\n`, files)
    if (!result.ok) throw new Error(result.reason)
  }
  if (freshFooter && normBlock(freshFooter) !== normBlock(commonBlock(root, footerRel))) {
    backup(footerRel)
    const result = writeFile(root, footerRel, `${freshFooter}\n`, files)
    if (!result.ok) throw new Error(result.reason)
  }
  for (const page of pages) {
    let html = page.html
    if (header) html = replaceBlock(html, 'header', header, '{include file="common/site_header" /}')
    if (footer) html = replaceBlock(html, 'footer', footer, '{include file="common/site_footer" /}')
    if (html === page.html) continue
    const result = writeFile(root, page.rel, html, files)
    if (!result.ok) throw new Error(result.reason)
  }
}

/** 原型每页对应的 jzcms 模板（application/index/view/jz/文件名.html）和原型原文 */
export function protoTemplates(): { name: string; rel: string; stem: string; html: string }[] {
  const pages = orderPages(readPrototypePages().filter((page) => page.html.includes('<')))
  const routes = navFileByName(pages)
  return pages.map((page) => {
    const stem = actionOfFile(pageFile(page, routes))
    return { name: page.name, rel: `application/index/view/jz/${stem}.html`, stem, html: page.html }
  })
}

/** 开发站里每一页都已按现在这一版原型抄过（原型改了要重抄）。 */
export function prototypeOnDisk(root: string): boolean {
  if (!root) return false
  const pages = orderPages(readPrototypePages().filter((page) => page.html.includes('<')))
  if (!pages.length) return false
  const routes = navFileByName(pages)
  const manifest = readCopyManifest(root)
  for (const page of pages) {
    let file = ''
    try {
      file = pageFile(page, routes)
    } catch {
      return false
    }
    const rel = `application/index/view/jz/${actionOfFile(file)}.html`
    const full = path.join(root, rel)
    if (!fs.existsSync(full) || isDefaultView(full)) return false
    if (manifest[rel]?.proto !== md5(page.html)) return false
    if (classesOffProto(root, rel, page.html, actionOfFile(file)).length) return false
  }
  return true
}

/** 开发站里各页仍写死的中文，供开发盘点核对。 */
export function hardcodedOnDisk(root: string): { page: string; words: string[] }[] {
  const pages = orderPages(readPrototypePages().filter((page) => page.html.includes('<')))
  const routes = navFileByName(pages)
  return pages.map((page) => {
    let html = page.html
    try {
      const full = path.join(root, `application/index/view/jz/${actionOfFile(pageFile(page, routes))}.html`)
      if (fs.existsSync(full)) html = fs.readFileSync(full, 'utf8')
    } catch {
      /* 文件名对不上时用原型 */
    }
    return { page: page.name, words: listHardcodedChinese(html) }
  })
}

export async function runDevBuild(): Promise<DevBuildResult> {
  const site = readLocalSite()
  if (!site?.root || !fs.existsSync(path.join(site.root, 'think')) || !fs.existsSync(path.join(site.root, 'application'))) {
    throw new Error('站点源码还没放好。先把 FastAdmin 放到这个站点里，再点一次确认原型。')
  }
  const pages = orderPages(writePrototypePages(readPrototypePages()))
  if (!pages.length) throw new Error('还没有确认过的原型页面。')
  const problems = pageLinkProblems(pages)
  if (problems.length) throw new Error(`原型链接没过检查，先回原型阶段改好再确认：${problems.join('；')}`)
  if (pages.some((page) => hasMarks(page.html))) {
    const stems = pages.map((page) => (page.file || '').replace(/\.html$/, '')).filter((file) => file && file !== 'index')
    const marks = pages.flatMap((page) => markProblems(page.html, page.name, stems).map((reason) => `「${page.name}」${reason}`))
    if (marks.length) throw new Error(`原型的 data 标记没过检查，先回原型阶段改好再确认：${marks.slice(0, 8).join('；')}`)
  }
  const routes = navFileByName(pages)
  const actions = new Map<string, string>()
  const urls = new Map<string, string>()
  for (const page of pages) {
    const file = pageFile(page, routes)
    const action = actionOfFile(file)
    const prev = [...actions.entries()].find(([, used]) => used === action)?.[0]
    if (prev) throw new Error(`「${page.name}」和「${prev}」用了同一个文件名 ${file}`)
    actions.set(page.name, action)
    urls.set(file, pageUrl(page, file))
    for (const alias of [`${page.name.trim()}.html`, page.file || '']) {
      const key = fileOf(alias)
      if (key && !urls.has(key)) urls.set(key, pageUrl(page, file))
    }
  }

  repairSealedWorkspace(site.root)
  const files: string[] = []
  const written: string[] = []
  const fresh: string[] = []
  const manifest = readCopyManifest(site.root)
  const protoOf = new Map<string, string>()
  const backupDir = `runtime/jz-dev-backup/${new Date().toISOString().replace(/[:.]/g, '-')}`
  const saved: string[] = []
  const backup = (rel: string) => backupFile(site.root, rel, backupDir, saved)
  status(true, '', files, '开发中')
  for (const page of pages) {
    const asset = actions.get(page.name) || ''
    const rel = `application/index/view/jz/${asset}.html`
    const existing = path.join(site.root, rel)
    const proto = md5(page.html)
    protoOf.set(rel, proto)
    const kept = fs.existsSync(existing) && !isDefaultView(existing)
    const drift = kept ? classesOffProto(site.root, rel, page.html, asset) : []
    if (drift.length) emitDevWork({ coding: true, file: rel, files: [...files], note: `${rel} 的 class 和原型对不上（${drift.slice(0, 6).join('、')}），按原型重抄这一页` })
    if (kept && manifest[rel]?.proto === proto && !drift.length) {
      written.push(rel)
      continue
    }
    if (kept) backup(rel)
    const parts = splitAssets(page.html)
    const images: { rel: string; bytes: Buffer }[] = []
    const htmlText = pullImages(parts.html, asset, images)
    const cssText = pullImages(parts.css, asset, images)
    const jsText = pullImages(parts.js, asset, images)
    for (const image of images) {
      const imageFile = writeBytes(site.root, image.rel, image.bytes, files)
      if (!imageFile.ok) throw new Error(imageFile.reason)
    }
    const cssRel = cssText ? `public/assets/css/${asset}.css` : ''
    const jsRel = jsText ? `public/assets/js/${asset}.js` : ''
    if (cssRel) {
      backup(cssRel)
      const cssFile = writeFile(site.root, cssRel, cssText, files)
      if (!cssFile.ok) throw new Error(cssFile.reason)
    }
    if (jsRel) {
      backup(jsRel)
      const jsFile = writeFile(site.root, jsRel, jsText, files)
      if (!jsFile.ok) throw new Error(jsFile.reason)
    }
    const html = rewritePageLinks(callAssets(htmlText, cssRel ? `/assets/css/${asset}.css` : '', jsRel ? `/assets/js/${asset}.js` : ''), urls)
    const result = writeFile(site.root, rel, html, files)
    if (!result.ok) throw new Error(result.reason)
    written.push(rel)
    fresh.push(rel)
    const stale = path.join(site.root, 'application', 'index', 'view', `${page.name}.html`)
    if (page.name !== '首页' && fs.existsSync(stale)) fs.unlinkSync(stale)
  }
  if (fresh.length) splitSharedChrome(site.root, fresh, files, backup)
  for (const rel of fresh) {
    manifest[rel] = { proto: protoOf.get(rel) || '', written: md5(fs.readFileSync(path.join(site.root, rel), 'utf8')) }
  }
  writeCopyManifest(site.root, manifest)
  const replaced = saved.filter((rel) => fresh.includes(rel))
  const note = replaced.length ? `已按原型重新覆盖 ${replaced.length} 页（原型改过，或模板 class 和原型对不上），旧文件在 ${backupDir}` : ''
  status(false, files[files.length - 1] || '', files, note)
  return { files, hardcoded: hardcodedOnDisk(site.root), replaced, backupDir: saved.length ? backupDir : '' }
}
