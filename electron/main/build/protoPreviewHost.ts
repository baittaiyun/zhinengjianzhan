/** 原型预览单独用 127.0.0.1 打开，不放进软件窗口里解析。样式和脚本从本机已下载的文件读。 */

import http from 'http'
import { readPreviewAsset } from './protoTemplate'

const pages = new Map<string, string>()
let server: http.Server | null = null
let port = 0
let seq = 0

function listen(): Promise<number> {
  if (server && port) return Promise.resolve(port)
  return new Promise((resolve, reject) => {
    const created = http.createServer((req, res) => {
      void servePreview(req, res).catch(() => {
        if (!res.headersSent) res.writeHead(500)
        res.end()
      })
    })
    created.once('error', reject)
    created.listen(0, '127.0.0.1', () => {
      const addr = created.address()
      port = addr && typeof addr === 'object' ? addr.port : 0
      server = created
      resolve(port)
    })
  })
}

async function servePreview(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const id = (req.url || '/').split('?')[0].replace(/^\//, '')
  if (id.startsWith('a/')) {
    const asset = await readPreviewAsset(id.slice(2))
    if (!asset) {
      res.writeHead(404, { 'cache-control': 'no-store' })
      res.end()
      return
    }
    res.writeHead(200, {
      'content-type': asset.type,
      'cache-control': 'no-store',
      'access-control-allow-origin': '*'
    })
    res.end(asset.body)
    return
  }
  const html = pages.get(id) || ''
  res.writeHead(html ? 200 : 404, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store'
  })
  res.end(html)
}

export async function publishPreviewPage(html: string): Promise<string> {
  const body = html.slice(0, 1_500_000)
  if (!body.trim()) return ''
  const live = await listen()
  const id = `p${++seq}`
  pages.set(id, body)
  while (pages.size > 6) {
    const oldest = pages.keys().next().value
    if (!oldest) break
    pages.delete(oldest)
  }
  return `http://127.0.0.1:${live}/${id}`
}
