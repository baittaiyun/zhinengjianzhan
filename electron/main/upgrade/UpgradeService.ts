import { createHash } from 'crypto'
import { spawn } from 'child_process'
import fs from 'fs'
import http from 'http'
import https from 'https'
import path from 'path'
import { app } from 'electron'
import { platformOrigin } from '../auth/AuthService'
import { asCard, emptyUpgrade, type UpgradeProgress, type UpgradeSnapshot } from '../../../src/shared/upgrade'

let cache: { at: number; snap: UpgradeSnapshot } | null = null

function currentVersion(): string {
  const files = [path.join(app.getAppPath(), 'version.json'), path.join(process.cwd(), 'version.json')]
  for (const file of files) {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as { version?: string }
      if (raw.version && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(raw.version)) return raw.version
    } catch {
      /* 下一处 */
    }
  }
  return /^\d+\.\d+\.\d+$/.test(app.getVersion()) ? app.getVersion() : '0.0.0'
}

async function load(): Promise<UpgradeSnapshot> {
  const current = currentVersion()
  const packaged = app.isPackaged
  const base = emptyUpgrade(current, packaged)
  try {
    const json = await postJson(platformOrigin() + '/api/jz/release/desktop', { version: current })
    const data = json.data && typeof json.data === 'object' ? (json.data as Record<string, unknown>) : {}
    return {
      ...base,
      latest: asCard(data.latest),
      history: Array.isArray(data.history) ? data.history.map(asCard).filter((row): row is NonNullable<typeof row> => row !== null) : []
    }
  } catch {
    return { ...base, offline: true, message: '暂时连不上柏态云' }
  }
}

export async function snapshot(refresh = false): Promise<UpgradeSnapshot> {
  if (!refresh && cache && Date.now() - cache.at < 20000) return cache.snap
  const snap = await load()
  cache = { at: Date.now(), snap }
  return snap
}

export async function gate(): Promise<{ force: boolean }> {
  const snap = await snapshot(false)
  const latest = snap.latest
  return { force: snap.packaged && Boolean(latest && latest.newer && latest.force && !latest.withdrawn) }
}

export async function install(id: number, onProgress: (progress: UpgradeProgress) => void): Promise<void> {
  if (process.platform !== 'win32') throw new Error('目前只在 Windows 安装包里升级')
  const packaged = app.isPackaged
  const snap = await snapshot(true)
  const latest = snap.latest
  if (!latest || latest.id !== id || !latest.newer || latest.withdrawn) throw new Error('没有可安装的新版本')
  if (!/^[a-f0-9]{64}$/.test(latest.sha256)) throw new Error('这一版没有校验值')
  const dir = path.join(app.getPath('temp'), 'jianzhan-zhiniao-2-upgrade')
  fs.mkdirSync(dir, { recursive: true })
  const dest = path.join(dir, `${latest.version}.exe`)
  onProgress({ percent: 0, message: '正在下载安装包…' })
  const onBytes = (got: number, header: number) => {
    const total = header || latest.size
    const percent = total > 0 ? Math.min(90, Math.round((got / total) * 90)) : 10
    onProgress({
      percent,
      message: total > 0 ? `下载中 ${Math.round(got / 1048576)} / ${Math.round(total / 1048576)} MB` : '下载中…'
    })
  }
  if (latest.url) await getFile(latest.url, dest, onBytes)
  else await postFile(platformOrigin() + '/api/jz/release/fetch', { product: 'desktop', id: String(latest.id) }, dest, onBytes)
  onProgress({ percent: 92, message: '正在核对安装包…' })
  const hash = await sha256(dest)
  if (hash !== latest.sha256) {
    fs.rmSync(dest, { force: true })
    throw new Error('校验失败，没有启动安装')
  }
  if (!packaged) {
    onProgress({ percent: 100, message: '核对通过' })
    return
  }
  onProgress({ percent: 100, message: '正在打开安装包…' })
  await new Promise<void>((resolve, reject) => {
    const child = spawn(dest, [], { detached: true, stdio: 'ignore', windowsHide: false })
    child.once('error', () => reject(new Error('安装包没有打开')))
    child.unref()
    setTimeout(resolve, 300)
  })
  setTimeout(() => app.quit(), 100)
}

function postJson(url: string, fields: Record<string, string>): Promise<{ code?: number; msg?: string; data?: unknown }> {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams(fields).toString()
    const req = requestOf(url, body, 8000, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => {
        try {
          const json = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { code?: number; msg?: string; data?: unknown }
          if (Number(json.code) !== 1) reject(new Error(json.msg || '柏态云没有回应'))
          else resolve(json)
        } catch {
          reject(new Error('柏态云没有回应'))
        }
      })
    })
    req.on('error', () => reject(new Error('暂时连不上柏态云')))
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('暂时连不上柏态云'))
    })
    req.write(body)
    req.end()
  })
}

function postFile(
  url: string,
  fields: Record<string, string>,
  dest: string,
  onBytes: (got: number, total: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams(fields).toString()
    const req = requestOf(url, body, 600000, (res) => {
      save(res, dest, onBytes, '下载失败').then(resolve, reject)
    })
    req.on('error', () => reject(new Error('暂时连不上柏态云')))
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('下载超时'))
    })
    req.write(body)
    req.end()
  })
}

// 平台清单里给的外部直链：跟随跳转，下载完照样核对 sha256。
function getFile(url: string, dest: string, onBytes: (got: number, total: number) => void, hops = 0): Promise<void> {
  return new Promise((resolve, reject) => {
    const target = new URL(url)
    if (target.protocol !== 'https:' && target.protocol !== 'http:') {
      reject(new Error('下载链接不正确'))
      return
    }
    const lib = target.protocol === 'https:' ? https : http
    const req = lib.get(target, { timeout: 600000 }, (res) => {
      const status = res.statusCode || 500
      const next = res.headers.location
      if (status >= 300 && status < 400 && next) {
        res.resume()
        if (hops >= 5) reject(new Error('下载链接跳转太多次'))
        else getFile(new URL(next, target).toString(), dest, onBytes, hops + 1).then(resolve, reject)
        return
      }
      save(res, dest, onBytes, '下载链接打不开').then(resolve, reject)
    })
    req.on('error', () => reject(new Error('下载链接打不开')))
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('下载超时'))
    })
  })
}

function save(
  res: http.IncomingMessage,
  dest: string,
  onBytes: (got: number, total: number) => void,
  fallback: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    const type = String(res.headers['content-type'] || '')
    if ((res.statusCode || 500) >= 400 || type.includes('json') || type.includes('text/html')) {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => {
        let message = type.includes('text/html') && (res.statusCode || 500) < 400 ? '下载链接打开的是网页，不是安装包' : fallback
        try {
          const json = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { msg?: string }
          if (json.msg) message = json.msg
        } catch {
          /* 保持原提示 */
        }
        reject(new Error(message))
      })
      return
    }
    const total = Number(res.headers['content-length'] || 0)
    const out = fs.createWriteStream(dest)
    let got = 0
    res.on('data', (chunk: Buffer) => {
      got += chunk.length
      onBytes(got, total)
    })
    res.on('error', () => reject(new Error('下载中断')))
    res.pipe(out)
    out.on('finish', () => resolve())
    out.on('error', () => reject(new Error('安装包没有存下来')))
  })
}

function requestOf(
  url: string,
  body: string,
  timeout: number,
  onResponse: (res: http.IncomingMessage) => void
): http.ClientRequest {
  const target = new URL(url)
  const origin = new URL(platformOrigin())
  if (target.host !== origin.host) throw new Error('升级地址不正确')
  const lib = target.protocol === 'https:' ? https : http
  return lib.request(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body)
      },
      timeout
    },
    onResponse
  )
}

function sha256(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    fs.createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', () => reject(new Error('安装包没有核对上')))
  })
}
