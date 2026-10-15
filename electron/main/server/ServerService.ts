import { randomUUID } from 'crypto'
import { safeStorage } from 'electron'
import { accountDir, accountFile } from '../auth/userScope'
import { readVaultText, writeVaultText } from '../auth/VaultService'
import { pickReachableHost, resolvePrompt } from './import-prompt'

export type ServerStatus = 'ok' | 'offline'

export type ServerPublic = {
  id: string
  name: string
  host: string
  status: ServerStatus
  statusLabel: string
  checkedAt: string | null
  detail: string
}

type StoredServer = {
  id: string
  name: string
  mcpUrl: string
  localHost?: string | null
  publicHost?: string | null
  tlsCert?: string | null
  tokenEnc: string
  status: ServerStatus
  statusLabel: string
  checkedAt: string | null
  detail: string
}

type ServerFile = { servers: StoredServer[] }

function storePath(): string {
  return accountFile('servers.json')
}

function load(): ServerFile {
  try {
    const text = readVaultText(storePath())
    if (!text) return { servers: [] }
    const raw = JSON.parse(text) as Partial<ServerFile>
    return { servers: Array.isArray(raw.servers) ? raw.servers : [] }
  } catch {
    return { servers: [] }
  }
}

function save(file: ServerFile): void {
  accountDir()
  writeVaultText(storePath(), JSON.stringify(file, null, 2))
}

function encryptToken(token: string): string {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('当前系统无法加密保存 Token，请以正常方式启动应用后再试')
  }
  return safeStorage.encryptString(token).toString('base64')
}

function decryptToken(enc: string): string {
  return safeStorage.decryptString(Buffer.from(enc, 'base64'))
}

function toPublic(row: StoredServer): ServerPublic {
  return {
    id: row.id,
    name: row.name,
    host: row.mcpUrl,
    status: row.status,
    statusLabel: row.statusLabel,
    checkedAt: row.checkedAt,
    detail: row.detail
  }
}

export function listServers(): ServerPublic[] {
  return load().servers.map(toPublic)
}

export function removeServer(id: string): ServerPublic[] {
  const file = load()
  file.servers = file.servers.filter((row) => row.id !== id)
  save(file)
  return file.servers.map(toPublic)
}

export async function testServer(id: string): Promise<ServerPublic> {
  const file = load()
  const row = file.servers.find((item) => item.id === id)
  if (!row) throw new Error('服务器不存在')
  const token = decryptToken(row.tokenEnc)
  const picked = await pickReachableHost({
    token,
    localHost: row.localHost || row.mcpUrl,
    publicHost: row.publicHost ?? null,
    tlsCert: row.tlsCert ?? null
  })
  if (picked.ping) {
    row.mcpUrl = picked.mcpUrl
    row.status = 'ok'
    row.statusLabel = '连接正常'
    row.detail = `${picked.via} · ${picked.ping.serverName}`
  } else {
    row.mcpUrl = picked.mcpUrl || row.mcpUrl
    row.status = 'offline'
    row.statusLabel = '连接失败'
    row.detail = picked.error
  }
  row.checkedAt = new Date().toISOString()
  save(file)
  return toPublic(row)
}

export async function saveServer(input: {
  id?: string
  name?: string
  prompt?: string
}): Promise<{ server: ServerPublic; message: string }> {
  const file = load()
  const existing = input.id ? file.servers.find((row) => row.id === input.id) : undefined
  const prompt = (input.prompt || '').trim()
  if (!prompt && !existing) throw new Error('请粘贴宝塔安装提示词')

  let name = (input.name || '').trim()
  let token = existing ? decryptToken(existing.tokenEnc) : ''
  let localHost = existing?.localHost ?? null
  let publicHost = existing?.publicHost ?? null
  let tlsCert = existing?.tlsCert ?? null
  let mcpUrl = existing?.mcpUrl || ''
  let via = ''
  let pingName = ''
  let probeError = ''

  if (prompt) {
    const info = await resolvePrompt(prompt)
    token = info.token
    localHost = info.localHost
    publicHost = info.publicHost
    tlsCert = info.tlsCert
    mcpUrl = info.localHost || info.publicHost || ''
    const picked = await pickReachableHost(info)
    mcpUrl = picked.mcpUrl || mcpUrl
    via = picked.via
    if (picked.ping) pingName = picked.ping.serverName
    else probeError = picked.error
  } else if (existing) {
    const picked = await pickReachableHost({
      token,
      localHost: localHost || mcpUrl,
      publicHost,
      tlsCert
    })
    mcpUrl = picked.mcpUrl || mcpUrl
    via = picked.via
    if (picked.ping) pingName = picked.ping.serverName
    else probeError = picked.error
  }

  if (!name) {
    try {
      name = new URL(mcpUrl).hostname
    } catch {
      name = '宝塔服务器'
    }
  }

  const row: StoredServer = {
    id: existing?.id || randomUUID(),
    name,
    mcpUrl,
    localHost,
    publicHost,
    tlsCert,
    tokenEnc: encryptToken(token),
    status: pingName ? 'ok' : 'offline',
    statusLabel: pingName ? '连接正常' : '连接失败',
    checkedAt: new Date().toISOString(),
    detail: pingName ? `${via} · ${pingName}` : probeError || '未连接'
  }
  if (existing) {
    const index = file.servers.findIndex((item) => item.id === existing.id)
    file.servers[index] = row
  } else {
    file.servers.unshift(row)
  }
  save(file)
  return {
    server: toPublic(row),
    message: pingName ? `已用${via}地址连接 ${pingName}` : probeError || '已保存，连接未成功'
  }
}

/** 上线用：取出 MCP 地址和 Token，只在主进程内使用 */
export function serverConn(id: string): { mcpUrl: string; token: string; ca?: string } {
  const row = load().servers.find((item) => item.id === id)
  if (!row) throw new Error('服务器不存在')
  return { mcpUrl: row.mcpUrl, token: decryptToken(row.tokenEnc), ca: row.tlsCert || undefined }
}
