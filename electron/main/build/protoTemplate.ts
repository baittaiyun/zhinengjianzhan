/** 看原型时，页面里的样式表和脚本改指本机已下载的文件。原稿地址不动。 */

import fs from 'fs'
import path from 'path'
import { dropForeignShares } from '../../../src/utils/dropForeignShares'
import { dropTemplateTop } from '../../../src/utils/protoFloat'
import { appendHardSweep } from './protoChecks'

const cssCache = new Map<string, string>()

function resolveUrl(value: string, base: URL): string {
  const raw = value.trim()
  if (!raw || raw.startsWith('data:') || raw.startsWith('#') || /^(?:mailto|tel|javascript):/i.test(raw)) return raw
  if (raw.startsWith('//')) return `https:${raw}`
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return raw
  try {
    return new URL(raw, base).toString()
  } catch {
    return raw
  }
}

const CSS_FILE_CAP = 260_000
const CSS_TOTAL_CAP = 900_000

/** 样式可以下载到本机备用。看原型不再把样式正文写进页面，避免窗口被整份样式占住。 */
export async function inlinePageCss(html: string): Promise<string> {
  if (!html) return html
  if (html.includes('data-jz-tpl')) return html
  const hrefs = stylesheetHrefs(html).filter((href) => /^https?:\/\//i.test(href)).slice(0, 12)
  const loaded = (await Promise.all(hrefs.map(async (href) => ({ href, text: await loadCss(href).catch(() => '') })))).filter((item) => item.text)
  let bundled = ''
  for (const item of loaded) {
    if (bundled.length >= CSS_TOTAL_CAP) break
    bundled += `${item.text}\n`
  }
  if (!bundled.trim()) return html
  const style = `<style data-jz-tpl>${bundled.replace(/<\/style/gi, '<\\/style')}</style>`
  const stripped = html
    .replace(/<link\b[^>]*rel\s*=\s*["'][^"']*stylesheet[^"']*["'][^>]*>\s*/gi, '')
    .replace(/<link\b[^>]*href\s*=\s*["'][^"']+\.css[^"']*["'][^>]*>\s*/gi, '')
  const at = stripped.search(/<\/body>/i)
  return at < 0 ? stripped + style : stripped.slice(0, at) + style + stripped.slice(at)
}

/** 看原型时，样式表和脚本改指本机已下载的文件。原稿地址不动。写在页面里、特别长的脚本正文拿掉。 */
export async function previewDocument(html: string): Promise<string> {
  if (!html) return ''
  html = appendHardSweep(dropTemplateTop(dropForeignShares(html)))
  const hrefs = linkedAssetHrefs(html)
  await Promise.all(hrefs.map((href) => ensureCached(href)))
  const pointed = pointAssetsLocal(html, hrefs)
  return pointed.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (all, attrs: string, body: string) => {
    if (/type\s*=\s*["'][^"']*(?:json|importmap)/i.test(attrs)) return all
    if (/\ssrc\s*=/i.test(attrs)) return all
    if (body.length > 4000) return ''
    return all
  })
}

function linkedAssetHrefs(html: string): string[] {
  const found: string[] = []
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0]
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1]?.trim() || ''
    const rel = tag.match(/\brel\s*=\s*["']([^"']+)["']/i)?.[1] || ''
    if (!href || !/^https?:\/\//i.test(href)) continue
    if (/stylesheet/i.test(rel) || /\.css(?:$|\?|#)/i.test(href)) found.push(href)
  }
  for (const match of html.matchAll(/<script\b[^>]*\ssrc\s*=\s*["']([^"']+)["']/gi)) {
    const src = match[1].trim()
    if (/^https?:\/\//i.test(src)) found.push(src)
  }
  return [...new Set(found)].slice(0, 24)
}

function previewAssetPath(href: string): string | null {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  const rel = path.relative(assetRoot(), localFile(url))
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null
  return `/a/${rel.split(path.sep).join('/')}`
}

async function ensureCached(href: string): Promise<void> {
  try {
    const file = localFile(new URL(href))
    if (fs.existsSync(file) && fs.statSync(file).size > 0) return
    await ensureText(href)
  } catch {
    /* 缺的文件由预览服务再下 */
  }
}

function pointAssetsLocal(html: string, hrefs: string[]): string {
  let next = html
  for (const href of [...hrefs].sort((a, b) => b.length - a.length)) {
    const local = previewAssetPath(href)
    if (!local) continue
    next = next.split(href).join(local)
  }
  return next
}

function stylesheetHrefs(html: string): string[] {
  const fromTags: string[] = []
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0]
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1]?.trim() || ''
    if (!href) continue
    const rel = tag.match(/\brel\s*=\s*["']([^"']+)["']/i)?.[1] || ''
    if (/stylesheet/i.test(rel) || (!rel && /\.css(?:$|\?|#)/i.test(href))) fromTags.push(href)
  }
  const loose = [...html.matchAll(/https?:\/\/[^"'()\s>]+\.css(?:\?[^"'()\s>]*)?/gi)].map((item) => item[0])
  return [...new Set([...fromTags.filter((href) => /^https?:\/\//i.test(href)), ...loose])].slice(0, 12)
}

async function bundleStyles(urls: string[]): Promise<string> {
  const parts: string[] = []
  for (const url of urls.slice(0, 8)) {
    const text = await loadCss(url).catch(() => '')
    if (!text || parts.join('\n').length >= CSS_TOTAL_CAP) continue
    parts.push(text)
  }
  return parts.join('\n').slice(0, CSS_TOTAL_CAP)
}

function assetRoot(): string {
  const base = process.env.APPDATA || process.cwd()
  const dir = path.join(base, 'jianzhan-zhiniao-2', 'proto-assets')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function localFile(url: URL): string {
  const host = url.hostname.replace(/[^a-z0-9.-]/gi, '_')
  const parts = decodeURIComponent(url.pathname)
    .replace(/\\/g, '/')
    .split('/')
    .map((part) => part.replace(/[<>:"|?*\u0000-\u001f]/g, '_'))
    .filter(Boolean)
  return path.join(assetRoot(), host, ...(parts.length ? parts : ['index']))
}

export async function readPreviewAsset(urlPath: string): Promise<{ body: Buffer; type: string } | null> {
  const resolved = resolvePreviewAsset(urlPath)
  if (!resolved) return null
  try {
    if (!fs.existsSync(resolved.file) || fs.statSync(resolved.file).size === 0) {
      const res = await fetch(resolved.remote, {
        headers: { 'user-agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(20_000)
      })
      if (!res.ok) return null
      const buf = Buffer.from(await res.arrayBuffer())
      if (!buf.length || /<\s*html[\s>]/i.test(buf.subarray(0, 400).toString('utf8'))) return null
      fs.mkdirSync(path.dirname(resolved.file), { recursive: true })
      fs.writeFileSync(resolved.file, buf)
    }
    let body = fs.readFileSync(resolved.file)
    if (/\.css$/i.test(resolved.file)) body = Buffer.from(rewriteCssToLocal(body.toString('utf8'), new URL(resolved.remote)))
    return { body, type: assetType(resolved.file) }
  } catch {
    return null
  }
}

function resolvePreviewAsset(urlPath: string): { file: string; remote: string } | null {
  let clean = urlPath
  try {
    clean = decodeURIComponent(urlPath)
  } catch {
    return null
  }
  clean = clean.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!clean || clean.includes('..')) return null
  const root = assetRoot()
  const file = path.resolve(root, clean)
  const rel = path.relative(root, file)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null
  return { file, remote: `https://${rel.split(path.sep).join('/')}` }
}

function rewriteCssToLocal(css: string, base: URL): string {
  const withUrls = css.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (all, quote: string, value: string) => {
    const raw = value.trim()
    if (!raw || raw.startsWith('data:') || raw.startsWith('#')) return all
    const abs = resolveUrl(raw, base)
    if (!/^https?:\/\//i.test(abs)) return all
    const local = previewAssetPath(abs)
    return local ? `url(${quote}${local}${quote})` : all
  })
  return withUrls.replace(/@import\s+(['"])([^'"]+)\1/gi, (all, quote: string, value: string) => {
    const abs = resolveUrl(value.trim(), base)
    if (!/^https?:\/\//i.test(abs)) return all
    const local = previewAssetPath(abs)
    return local ? `@import ${quote}${local}${quote}` : all
  })
}

function assetType(file: string): string {
  const types: Record<string, string> = {
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.eot': 'application/vnd.ms-fontobject',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.json': 'application/json'
  }
  return types[path.extname(file).toLowerCase()] || 'application/octet-stream'
}

async function ensureText(href: string): Promise<string> {
  const url = new URL(href)
  const file = localFile(url)
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return fs.readFileSync(file, 'utf8')
  const raw = await getText(url.toString())
  if (!raw.trim() || /<\s*html[\s>]/i.test(raw.slice(0, 400))) return ''
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, raw, 'utf8')
  return raw
}

async function loadCss(href: string): Promise<string> {
  const cached = cssCache.get(href)
  if (cached != null) return cached
  const url = new URL(href)
  const raw = await ensureText(href)
  if (!raw.trim() || /<\s*html[\s>]/i.test(raw.slice(0, 400))) {
    cssCache.set(href, '')
    return ''
  }
  let text = raw.slice(0, CSS_FILE_CAP)
  const imports = [...text.matchAll(/@import\s+(?:url\(\s*)?['"]([^'"]+)['"][^;]*;/gi)]
  for (const item of imports) {
    const next = resolveUrl(item[1], url)
    const body = /^https?:\/\//i.test(next) ? await loadCss(next).catch(() => '') : ''
    text = text.replace(item[0], body)
  }
  text = absolutizeCssUrls(text, url)
  cssCache.set(href, text)
  return text
}

function absolutizeCssUrls(css: string, base: URL): string {
  return css.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (all, quote: string, value: string) => {
    const raw = value.trim()
    const next = resolveUrl(raw, base)
    return next === raw ? all : `url(${quote}${next}${quote})`
  })
}

async function getText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { accept: 'text/html,text/css,*/*', 'user-agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(20_000)
  })
  if (!res.ok) throw new Error(`文件返回 ${res.status}`)
  return res.text()
}
