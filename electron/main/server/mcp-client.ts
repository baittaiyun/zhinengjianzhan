import https from 'https'
import { lookupLocalAddress } from './local-address'

export type McpPingResult = {
  serverName: string
  protocolVersion: string
}

function parseMcpBody(raw: string): { result?: { serverInfo?: { name?: string }; protocolVersion?: string }; error?: { message?: string } } {
  const trimmed = raw.trim()
  if (!trimmed) throw new Error('MCP 没有返回内容')
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return JSON.parse(trimmed) as ReturnType<typeof parseMcpBody>
  }
  for (const line of trimmed.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue
    const payload = line.slice(5).trim()
    if (!payload || payload === '[DONE]') continue
    try {
      return JSON.parse(payload) as ReturnType<typeof parseMcpBody>
    } catch {
      /* 下一行 */
    }
  }
  throw new Error('MCP 返回了无法识别的内容')
}

function postJson(
  url: URL,
  token: string,
  body: string,
  ca?: string
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: 'POST',
        ca: ca || undefined,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: `Bearer ${token}`,
          'Content-Length': Buffer.byteLength(body)
        },
        timeout: 15000,
        rejectUnauthorized: !ca
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => {
          resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString('utf-8') })
        })
      }
    )
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('连接超时，请确认 8765 已放行且本机 IP 在白名单内'))
    })
    req.on('error', (error) => {
      const raw = error.message || ''
      if (/disconnected before secure TLS|ECONNRESET|ECONNREFUSED|EHOSTUNREACH|ETIMEDOUT/i.test(raw)) {
        reject(new Error('端口未通或被防火墙重置'))
        return
      }
      reject(new Error(raw || '无法连接宝塔 MCP'))
    })
    req.write(body)
    req.end()
  })
}

export function assertMcpUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new Error('MCP 地址格式不正确')
  }
  if (url.protocol !== 'https:') throw new Error('MCP 地址必须是 https')
  if (!url.pathname.replace(/\/+$/, '').endsWith('/mcp')) {
    throw new Error('请填写插件「安全授权」里的完整地址，以 /mcp 结尾')
  }
  return url
}

/** 用 MCP initialize 探测宝塔 MCP 是否可连通。Token 不写入日志。 */
async function httpMessage(status: number, text: string): Promise<string> {
  try {
    const body = JSON.parse(text) as { msg?: string; message?: string }
    if (body.msg === 'ip denied') {
      try {
        const address = await lookupLocalAddress()
        const vpn = /vpn|tun|tap|clash|wireguard/i.test(address.via)
          ? `当前走 ${address.via}，出口地址会变。`
          : ''
        return `IP 被拒绝。这次出口是 ${address.publicIp}。${vpn}请把这个地址加入宝塔白名单并保存。`
      } catch {
        return 'IP 被拒绝，请把本机公网 IP 加入宝塔 MCP 白名单'
      }
    }
    if (body.msg || body.message) return String(body.msg || body.message)
  } catch {
    /* 非 JSON */
  }
  if (status === 401 || status === 403) return '授权失败，请核对 Token 与 IP 白名单'
  return `MCP 返回 HTTP ${status}`
}

export async function pingBaotaMcp(mcpUrl: string, token: string, ca?: string): Promise<McpPingResult> {
  const url = assertMcpUrl(mcpUrl)
  const secret = token.trim()
  if (!secret) throw new Error('请填写 MCP 授权 Token')
  const body = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'jianzhan-zhiniao', version: '2.0' }
    }
  })
  const { status, text } = await postJson(url, secret, body, ca)
  if (status === 401 || status === 403 || status >= 400) throw new Error(await httpMessage(status, text))
  const payload = parseMcpBody(text)
  if (payload.error?.message) throw new Error(payload.error.message)
  return {
    serverName: payload.result?.serverInfo?.name || '宝塔 MCP',
    protocolVersion: payload.result?.protocolVersion || ''
  }
}
