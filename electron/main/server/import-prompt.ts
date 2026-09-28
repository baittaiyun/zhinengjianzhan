import https from 'https'
import { assertMcpUrl, pingBaotaMcp, type McpPingResult } from './mcp-client'

export type ParsedMcpInfo = {
  token: string
  localHost: string | null
  publicHost: string | null
  tlsCert: string | null
}

function fetchText(rawUrl: string): Promise<string> {
  const url = new URL(rawUrl)
  if (url.protocol !== 'https:') throw new Error('安装说明地址必须是 https')
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      { method: 'GET', timeout: 20000, rejectUnauthorized: false },
      (res) => {
        if (res.statusCode && res.statusCode >= 400) {
          res.resume()
          reject(new Error(`下载安装说明失败 HTTP ${res.statusCode}，链接可能已过期（约 10 分钟）`))
          return
        }
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
      }
    )
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('下载安装说明超时'))
    })
    req.on('error', (error) => reject(new Error(error.message || '下载安装说明失败')))
    req.end()
  })
}

export function extractPromptUrl(text: string): string {
  const match = text.match(/https:\/\/[^\s<>"'）)]+/i)
  if (!match) throw new Error('没有找到安装说明链接，请粘贴宝塔弹窗里的整段文字')
  return match[0]
}

export function parseMcpInfoMarkdown(markdown: string): ParsedMcpInfo {
  const fenced = markdown.match(/```json\s*([\s\S]*?)```/)
  const raw = fenced?.[1]?.trim()
  if (!raw) throw new Error('安装说明里没有找到凭据 JSON')
  let info: {
    api_token?: string
    local_host?: string
    public_host?: string
    url?: string
    tls_cert?: string
  }
  try {
    info = JSON.parse(raw) as typeof info
  } catch {
    throw new Error('安装说明里的凭据 JSON 无法解析')
  }
  const token = String(info.api_token || '').trim()
  if (!token) throw new Error('安装说明里没有 api_token')
  const localHost = info.local_host ? assertMcpUrl(info.local_host).toString() : null
  const publicHost = info.public_host ? assertMcpUrl(info.public_host).toString() : null
  const single = !localHost && !publicHost && info.url ? assertMcpUrl(info.url).toString() : null
  if (!localHost && !publicHost && !single) throw new Error('安装说明里没有 MCP 地址')
  return {
    token,
    localHost: localHost || single,
    publicHost,
    tlsCert: info.tls_cert?.includes('BEGIN CERTIFICATE') ? info.tls_cert : null
  }
}

export async function resolvePrompt(text: string): Promise<ParsedMcpInfo> {
  const trimmed = text.trim()
  if (trimmed.includes('"api_token"') || trimmed.includes('```json')) {
    return parseMcpInfoMarkdown(trimmed)
  }
  const url = extractPromptUrl(trimmed)
  const markdown = await fetchText(url)
  return parseMcpInfoMarkdown(markdown)
}

function isTransportError(message: string): boolean {
  return /ECONN|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|EPROTO|EPIPE|EAI_AGAIN|socket hang up|disconnected before secure TLS|端口未通|certificate|UNABLE_TO_VERIFY|hostname|self-signed|超时|getaddrinfo/i.test(
    message
  )
}

async function pingHost(url: string, info: ParsedMcpInfo): Promise<McpPingResult> {
  try {
    return await pingBaotaMcp(url, info.token, info.tlsCert || undefined)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!info.tlsCert || !/certificate|UNABLE_TO_VERIFY|hostname|self-signed/i.test(message)) throw error
    return pingBaotaMcp(url, info.token)
  }
}

/** 内网不通就改试公网。只有拿到 HTTP 应答（例如 IP 被拒绝）才停止。 */
export async function pickReachableHost(info: ParsedMcpInfo): Promise<{
  mcpUrl: string
  via: '内网' | '公网'
  ping: McpPingResult | null
  error: string
}> {
  const attempts: { url: string; via: '内网' | '公网' }[] = []
  if (info.localHost) attempts.push({ url: info.localHost, via: '内网' })
  if (info.publicHost && info.publicHost !== info.localHost) attempts.push({ url: info.publicHost, via: '公网' })
  const notes: string[] = []
  let lastUrl = info.publicHost || info.localHost || ''
  let lastVia: '内网' | '公网' = info.publicHost ? '公网' : '内网'
  for (const item of attempts) {
    try {
      const ping = await pingHost(item.url, info)
      return { mcpUrl: item.url, via: item.via, ping, error: '' }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      notes.push(`${item.via}：${message}`)
      lastUrl = item.url
      lastVia = item.via
      if (!isTransportError(message)) break
    }
  }
  return {
    mcpUrl: lastUrl,
    via: lastVia,
    ping: null,
    error: notes.join('；') || '没有可用的 MCP 地址'
  }
}
