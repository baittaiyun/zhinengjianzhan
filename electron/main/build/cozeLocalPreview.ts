import crypto from 'crypto'
import fs from 'fs'
import http from 'http'
import path from 'path'
import { app } from 'electron'
import { currentSiteId } from '../agent/buildSession'

/** 扣子显示做完之后，先用扣子预览 10 分钟，到点改读本机文件，不提示。 */
const COZE_PREVIEW_MS = 10 * 60 * 1000
const MAX_FILES = 160
const MAX_BYTES = 12 * 1024 * 1024

const NAV =
  '<script data-jz-nav>(function(){document.addEventListener("click",function(e){var n=e.target&&e.target.closest&&e.target.closest("a[href]");if(!n||e.button)return;var h=n.getAttribute("href")||"";if(!h||h.charAt(0)==="#"||/^javascript:/i.test(h))return;var u;try{u=new URL(h,location.href)}catch(err){return}if(u.origin!==location.origin)return;e.preventDefault();e.stopPropagation();location.assign(u.pathname+u.search+u.hash)},true)})();</script>'

type Entry = { rel: string; etag: string; size: number; hash: string; type: string }
type Manifest = { origin: string; files: Record<string, Entry> }

let server: http.Server | null = null
let port = 0
let root = ''
let origin = ''
let mode: 'remote' | 'local' = 'remote'
let remoteDead = false
let switchAt = 0
let switchTimer: NodeJS.Timeout | null = null
let syncGen = 0
let preparedKey = ''
let manifest: Manifest = { origin: '', files: {} }
let onTurnLocal: (() => void) | null = null

/** 这一轮扣子预览是否还在 10 分钟内。 */
export function cozePreviewStillLive(shownAt: number): boolean {
  const start = shownAt > 0 ? shownAt : Date.now()
  return Date.now() < start + COZE_PREVIEW_MS
}

/** 本机预览地址。到点改读本机文件时，用它把右边页面换掉，不另外出提示。 */
export function cozePreviewFrame(): string {
  return port ? `http://127.0.0.1:${port}/` : ''
}

export function onCozePreviewTurnLocal(fn: () => void): void {
  onTurnLocal = fn
}
export async function prepareCozePreview(previewUrl: string, shownAt: number, fresh: boolean): Promise<string> {
  const site = currentSiteId()
  if (!site) throw new Error('还没有打开站点')
  const nextOrigin = new URL(previewUrl).origin
  const nextRoot = path.join(app.getPath('userData'), 'coze-preview', site)
  if (nextRoot !== root || nextOrigin !== origin) {
    origin = nextOrigin
    root = nextRoot
    fs.mkdirSync(path.join(root, 'files'), { recursive: true })
    manifest = readManifest()
    if (manifest.origin !== origin) {
      fs.rmSync(path.join(root, 'files'), { recursive: true, force: true })
      fs.mkdirSync(path.join(root, 'files'), { recursive: true })
      manifest = { origin, files: {} }
      writeManifest()
    }
  }
  await listen()
  const key = `${site}|${origin}|${shownAt}`
  if (!fresh && key === preparedKey) return `http://127.0.0.1:${port}/`
  preparedKey = key
  remoteDead = false
  switchAt = (shownAt > 0 ? shownAt : Date.now()) + COZE_PREVIEW_MS
  const due = Date.now() >= switchAt
  mode = due && hasPage('/') ? 'local' : 'remote'
  if (mode === 'remote') {
    schedule()
    const gen = ++syncGen
    void syncChanged(gen).catch(() => undefined)
  } else if (switchTimer) {
    clearTimeout(switchTimer)
    switchTimer = null
  }
  return `http://127.0.0.1:${port}/`
}

function schedule(): void {
  if (switchTimer) clearTimeout(switchTimer)
  const wait = Math.max(0, switchAt - Date.now())
  switchTimer = setTimeout(() => {
    turnLocal()
  }, wait)
}

function turnLocal(): void {
  if (!hasPage('/')) return
  if (mode === 'local') return
  mode = 'local'
  if (switchTimer) {
    clearTimeout(switchTimer)
    switchTimer = null
  }
  onTurnLocal?.()
}

function listen(): Promise<void> {
  if (server && port) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const created = http.createServer((req, res) => {
      void onRequest(req, res)
    })
    created.once('error', reject)
    created.listen(0, '127.0.0.1', () => {
      const addr = created.address()
      port = addr && typeof addr === 'object' ? addr.port : 0
      server = created
      resolve()
    })
  })
}

async function onRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  try {
    const target = safeTarget(req.url || '/')
    if (!target) {
      res.writeHead(400)
      res.end()
      return
    }
    if (req.method === 'POST' && mode === 'remote' && !remoteDead) {
      await proxyPost(req, res, target)
      return
    }
    if (mode === 'local' || remoteDead) {
      serveCached(res, stripRsc(target))
      return
    }
    const pulled = await pull(target, false)
    if (pulled.down) {
      remoteDead = true
      turnLocal()
      serveCached(res, stripRsc(target))
      return
    }
    if (!pulled.body) {
      serveCached(res, target)
      return
    }
    send(res, pulled.status, pulled.type, pulled.body)
  } catch {
    if (!res.headersSent) {
      res.writeHead(502)
      res.end()
    }
  }
}

function serveCached(res: http.ServerResponse, target: string): void {
  const hit = readFile(target)
  if (!hit) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('这一页还没有下载到本机')
    return
  }
  send(res, 200, hit.type, hit.body)
}

function send(res: http.ServerResponse, status: number, type: string, body: Buffer): void {
  const out = type.includes('text/html') ? injectNav(body) : body
  res.writeHead(status, {
    'content-type': type || 'application/octet-stream',
    'content-length': String(out.length),
    'cache-control': 'no-store'
  })
  res.end(out)
}

async function proxyPost(req: http.IncomingMessage, res: http.ServerResponse, target: string): Promise<void> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  const remote = await fetch(origin + target, {
    method: 'POST',
    headers: { 'content-type': String(req.headers['content-type'] || 'application/x-www-form-urlencoded') },
    body: Buffer.concat(chunks),
    signal: AbortSignal.timeout(20_000)
  })
  const body = Buffer.from(await remote.arrayBuffer())
  send(res, remote.status, remote.headers.get('content-type') || 'text/plain; charset=utf-8', body)
}

async function syncChanged(gen: number): Promise<void> {
  const pages = ['/']
  const assets: string[] = []
  const seen = new Set<string>()
  while ((pages.length || assets.length) && seen.size < MAX_FILES) {
    if (gen !== syncGen) return
    const target = pages.shift() || assets.shift() || ''
    if (!target || seen.has(target)) continue
    seen.add(target)
    const pulled = await pull(target, true).catch(() => null)
    if (!pulled) continue
    if (pulled.down) {
      remoteDead = true
      turnLocal()
      return
    }
    if (!pulled.body) continue
    const kind = pulled.type
    if (!kind.includes('text/html') && !kind.includes('text/css')) continue
    for (const link of collectLinks(pulled.body.toString('utf8'), kind)) {
      if (seen.has(link) || pages.includes(link) || assets.includes(link)) continue
      if (isPage(link)) pages.push(link)
      else assets.push(link)
    }
  }
  if (gen === syncGen && Date.now() >= switchAt) turnLocal()
}

async function pull(
  target: string,
  onlyChanged: boolean
): Promise<{ status: number; type: string; body: Buffer | null; changed: boolean; down: boolean }> {
  const prev = manifest.files[target]
  if (onlyChanged && prev && (await sameSize(target, prev))) {
    const cached = readFile(target)
    return { status: 200, type: prev.type, body: cached?.body || null, changed: false, down: false }
  }
  const headers: Record<string, string> = { accept: '*/*' }
  if (onlyChanged && prev?.etag) headers['if-none-match'] = prev.etag
  const remote = await fetch(origin + target, { headers, signal: AbortSignal.timeout(20_000) })
  if (remote.status === 304 && prev) {
    const cached = readFile(target)
    return { status: 200, type: prev.type, body: cached?.body || null, changed: false, down: false }
  }
  const body = Buffer.from(await remote.arrayBuffer())
  const type = remote.headers.get('content-type') || guessType(target)
  if (isDown(remote.status, body)) return { status: remote.status, type, body: null, changed: false, down: true }
  if (!remote.ok || body.length > MAX_BYTES) return { status: remote.status, type, body: null, changed: false, down: false }
  const hash = crypto.createHash('sha256').update(body).digest('hex')
  const changed = !prev || prev.hash !== hash
  if (changed) {
    const rel = storageRel(target)
    fs.mkdirSync(path.dirname(path.join(root, 'files', rel)), { recursive: true })
    const tmp = path.join(root, 'files', rel + '.part')
    const dest = path.join(root, 'files', rel)
    fs.writeFileSync(tmp, body)
    fs.rmSync(dest, { force: true })
    fs.renameSync(tmp, dest)
    manifest.files[target] = {
      rel,
      etag: remote.headers.get('etag') || '',
      size: body.length,
      hash,
      type
    }
    writeManifest()
  }
  return { status: remote.status, type, body, changed, down: false }
}

async function sameSize(target: string, prev: Entry): Promise<boolean> {
  if (!prev.size || prev.etag) return false
  try {
    const head = await fetch(origin + target, { method: 'HEAD', signal: AbortSignal.timeout(12_000) })
    const len = Number(head.headers.get('content-length') || 0)
    return head.ok && len > 0 && len === prev.size
  } catch {
    return false
  }
}

function isPage(target: string): boolean {
  const pathname = target.split('?')[0] || '/'
  if (pathname.startsWith('/_next/')) return false
  return !path.posix.extname(pathname)
}

function collectLinks(text: string, type: string): string[] {
  const found: string[] = []
  const push = (raw: string) => {
    const value = raw.trim().replace(/^['"]|['"]$/g, '')
    if (!value || value.startsWith('#') || value.startsWith('data:') || /^mailto:|^tel:|^javascript:/i.test(value)) return
    let abs: URL
    try {
      abs = new URL(value, origin + '/')
    } catch {
      return
    }
    if (abs.origin !== origin) return
    if (abs.pathname.includes('..')) return
    found.push(abs.pathname + abs.search)
  }
  if (type.includes('text/css')) {
    for (const match of text.matchAll(/url\(([^)]+)\)/g)) push(match[1] || '')
    return found
  }
  for (const match of text.matchAll(/\b(?:href|src)\s*=\s*["']([^"']+)["']/gi)) push(match[1] || '')
  for (const match of text.matchAll(/\bsrcset\s*=\s*["']([^"']+)["']/gi)) {
    for (const part of (match[1] || '').split(',')) push(part.trim().split(/\s+/)[0] || '')
  }
  return found
}

function isDown(status: number, body: Buffer): boolean {
  if (status !== 404 && status < 500) return false
  const text = body.subarray(0, 400).toString('utf8')
  return text.includes('instance_not_found') || text.includes('Service Unavailable')
}

function hasPage(target: string): boolean {
  return Boolean(manifest.files[target] && fs.existsSync(path.join(root, 'files', manifest.files[target].rel)))
}

function readFile(target: string): { type: string; body: Buffer } | null {
  const entry = manifest.files[target]
  if (!entry) return null
  const file = path.join(root, 'files', entry.rel)
  if (!fs.existsSync(file)) return null
  return { type: entry.type || guessType(entry.rel), body: fs.readFileSync(file) }
}

function storageRel(target: string): string {
  const url = new URL(target, origin + '/')
  let name = decodeURIComponent(url.pathname)
  if (name.endsWith('/')) name += 'index.html'
  if (!path.posix.extname(name)) name += '.html'
  if (url.search) {
    const ext = path.posix.extname(name)
    const stamp = crypto.createHash('sha256').update(url.search).digest('hex').slice(0, 12)
    name = name.slice(0, -ext.length) + '__' + stamp + ext
  }
  const rel = name.replace(/^\/+/, '').replace(/\\/g, '/')
  if (!rel || rel.split('/').includes('..')) throw new Error('路径不对')
  return rel
}

function safeTarget(input: string): string {
  const raw = input.split('#')[0] || '/'
  if (raw.includes('\\') || raw.includes('..')) return ''
  const url = new URL(raw, 'http://127.0.0.1')
  return url.pathname + url.search
}

function stripRsc(target: string): string {
  const url = new URL(target, 'http://127.0.0.1')
  url.searchParams.delete('_rsc')
  return url.pathname + url.search
}

function guessType(target: string): string {
  const ext = path.posix.extname(target.split('?')[0] || '').toLowerCase()
  if (ext === '.css') return 'text/css; charset=utf-8'
  if (ext === '.js') return 'text/javascript; charset=utf-8'
  if (ext === '.png') return 'image/png'
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
  if (ext === '.webp') return 'image/webp'
  if (ext === '.svg') return 'image/svg+xml'
  if (ext === '.ico') return 'image/x-icon'
  if (ext === '.json') return 'application/json; charset=utf-8'
  if (ext === '.woff2') return 'font/woff2'
  return 'text/html; charset=utf-8'
}

function injectNav(body: Buffer): Buffer {
  const html = body.toString('utf8')
  if (html.includes('data-jz-nav')) return body
  if (/<head[^>]*>/i.test(html)) return Buffer.from(html.replace(/<head[^>]*>/i, (tag) => `${tag}${NAV}`), 'utf8')
  return Buffer.from(NAV + html, 'utf8')
}

function readManifest(): Manifest {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')) as Manifest
    if (parsed && parsed.files && typeof parsed.files === 'object') {
      return { origin: String(parsed.origin || ''), files: parsed.files }
    }
  } catch {
    /* 还没有下载过 */
  }
  return { origin: '', files: {} }
}

function writeManifest(): void {
  if (!root) return
  const tmp = path.join(root, 'manifest.json.part')
  const dest = path.join(root, 'manifest.json')
  fs.writeFileSync(tmp, JSON.stringify(manifest))
  fs.rmSync(dest, { force: true })
  fs.renameSync(tmp, dest)
}
