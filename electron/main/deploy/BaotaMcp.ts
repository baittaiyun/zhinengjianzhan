import { app } from 'electron'
import fs from 'fs'
import https from 'https'
import path from 'path'

function mask(value: unknown): string {
  return JSON.stringify(value ?? null)
    .replace(/(password|pass|db_password|token)(\\*"\s*:\s*\\*")[^"\\]*/gi, '$1$2***')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/g, 'Bearer ***')
}

/** 上线排错用：工具名、参数、返回写进 userData/deploy-mcp.log，密码打码 */
function trace(name: string, args: unknown, out: unknown): void {
  try {
    const line = `[${new Date().toISOString()}] ${name} ${mask(args).slice(0, 1500)}\n  => ${mask(out).slice(0, 3000)}\n`
    fs.appendFileSync(path.join(app.getPath('userData'), 'deploy-mcp.log'), line)
  } catch {
    /* 日志写不进去不影响上线 */
  }
}

export type BtConn = { mcpUrl: string; token: string; ca?: string }
export type BtResult = { status: boolean; msg: string; data?: any; task_id?: string; [key: string]: any }

type Rpc = { result?: any; error?: { message?: string } }

function parseBody(raw: string): Rpc {
  const text = raw.trim()
  if (text.startsWith('{')) return JSON.parse(text) as Rpc
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue
    try {
      return JSON.parse(line.slice(5).trim()) as Rpc
    } catch {
      /* 下一行 */
    }
  }
  throw new Error('宝塔 MCP 返回了无法识别的内容')
}

/** 宝塔 MCP 的 JSON-RPC 客户端：先 initialize，再按 tools/call 调用工具。Token 不写日志。 */
export class BaotaMcp {
  private session = ''
  private seq = 0

  constructor(private conn: BtConn) {}

  private post(method: string, params: unknown, timeout = 60000): Promise<Rpc> {
    const body = JSON.stringify({ jsonrpc: '2.0', id: ++this.seq, method, params })
    const url = new URL(this.conn.mcpUrl)
    return new Promise((resolve, reject) => {
      const req = https.request(
        url,
        {
          method: 'POST',
          ca: this.conn.ca || undefined,
          rejectUnauthorized: !this.conn.ca,
          timeout,
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
            Authorization: `Bearer ${this.conn.token}`,
            'Content-Length': Buffer.byteLength(body),
            ...(this.session ? { 'Mcp-Session-Id': this.session } : {})
          }
        },
        (res) => {
          const sid = res.headers['mcp-session-id']
          if (typeof sid === 'string' && sid) this.session = sid
          const chunks: Buffer[] = []
          res.on('data', (c: Buffer) => chunks.push(c))
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf-8')
            if ((res.statusCode || 0) >= 400) {
              reject(new Error(`宝塔 MCP 返回 HTTP ${res.statusCode}：${text.slice(0, 200)}`))
              return
            }
            if (!text.trim()) {
              resolve({ result: {} })
              return
            }
            try {
              resolve(parseBody(text))
            } catch (error) {
              reject(error)
            }
          })
        }
      )
      req.on('timeout', () => req.destroy(new Error('连接宝塔 MCP 超时')))
      req.on('error', (error) => reject(error))
      req.write(body)
      req.end()
    })
  }

  async open(): Promise<void> {
    const r = await this.post('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'jianzhan-zhiniao', version: '2.0' }
    })
    if (r.error) throw new Error(r.error.message || '宝塔 MCP 初始化失败')
    await this.post('notifications/initialized', {}).catch(() => undefined)
  }

  async tools(): Promise<string[]> {
    const names: string[] = []
    let cursor: string | undefined
    do {
      const r = await this.post('tools/list', cursor ? { cursor } : {})
      if (r.error) throw new Error(r.error.message || '读取宝塔工具清单失败')
      for (const t of r.result?.tools || []) if (t?.name) names.push(String(t.name))
      cursor = r.result?.nextCursor || undefined
    } while (cursor)
    return names
  }

  async call(name: string, args: Record<string, unknown> = {}, timeout = 120000): Promise<BtResult> {
    let r: Rpc
    try {
      r = await this.post('tools/call', { name, arguments: args }, timeout)
    } catch (error) {
      trace(name, args, { error: error instanceof Error ? error.message : String(error) })
      throw error
    }
    trace(name, args, r.error ? { error: r.error } : r.result)
    if (r.error) throw new Error(`${name}：${r.error.message || '调用失败'}`)
    const res = r.result || {}
    let out: any = res.structuredContent
    if (!out) {
      const text = (res.content || []).filter((c: any) => c?.type === 'text').map((c: any) => c.text).join('\n')
      try {
        out = JSON.parse(text)
      } catch {
        out = { status: !res.isError, msg: text }
      }
    }
    if (typeof out.status !== 'boolean') out.status = !res.isError
    out.msg = String(out.msg ?? '')
    return out as BtResult
  }

  /** 调用并要求 status=true，失败抛出带工具名的错误 */
  async must(name: string, args: Record<string, unknown> = {}, timeout?: number): Promise<BtResult> {
    const out = await this.call(name, args, timeout)
    if (!out.status) throw new Error(`${name} 失败：${out.msg || '没有说明'}`)
    return out
  }

  /** 执行命令；转到后台时轮询 BashStatus，直到结束 */
  async bash(command: string, description: string, maxMs = 30 * 60000): Promise<{ ok: boolean; out: string }> {
    let r = await this.call('Bash', { command, description, timeout: 20 })
    const start = Date.now()
    while (r.task_id && !this.finished(r)) {
      if (Date.now() - start > maxMs) {
        await this.call('BashStop', { task_id: r.task_id }).catch(() => undefined)
        return { ok: false, out: '命令超时，已停止' }
      }
      const s = await this.call('BashStatus', { task_id: r.task_id, wait: true, timeout: 20 })
      r = { ...s, task_id: this.finished(s) ? undefined : r.task_id }
    }
    const data = r.data || {}
    const out = [data.stdout, data.stderr, data.output, r.msg].filter((x) => typeof x === 'string' && x).join('\n')
    const code = data.exit_code ?? data.returncode ?? data.code
    return { ok: r.status && (code === undefined || Number(code) === 0), out }
  }

  private finished(r: BtResult): boolean {
    const st = String(r.data?.status || r.data?.state || '').toLowerCase()
    if (!r.task_id) return true
    return ['done', 'finished', 'completed', 'success', 'failed', 'error', 'stopped', 'exited'].includes(st)
  }
}
