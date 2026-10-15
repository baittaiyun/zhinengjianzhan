import { createHash } from 'crypto'
import fs from 'fs'
import { safeStorage } from 'electron'
import { accountDir, accountFile } from '../auth/userScope'
import { readVaultText, writeVaultText } from '../auth/VaultService'
import { readPrototypePages } from '../agent/buildSession'
import { graftSiteHeader, siteHeaderHtml } from '../build/protoChrome'
import { englishPageFile, navFileByName } from '../../../src/utils/protoNav'

const API_BASE = 'https://api.cloudflare.com/client/v4'
const MAX_ASSET_BYTES = 25 * 1024 * 1024
const REQUEST_TIMEOUT_MS = 60_000
const DEFAULT_PROJECT = 'jz-preview-test'
const PRODUCTION_BRANCH = 'main'

export type CloudflarePreviewConfigPublic = {
  accountId: string
  projectName: string
  hasToken: boolean
  lastUrl: string
  updatedAt: string | null
}

type StoredConfig = {
  accountId: string
  projectName: string
  tokenEnc: string
  lastUrl: string
  updatedAt: string | null
}

type CloudflareEnvelope<T> = {
  success: boolean
  result: T
  errors?: Array<{ code?: number; message?: string }>
  messages?: Array<{ code?: number; message?: string }>
}

type CloudflareProject = {
  name: string
  subdomain?: string
  domains?: string[]
}

type CloudflareDeployment = {
  id: string
  url?: string
}

type CloudflareDeploymentDetail = {
  id: string
  latest_stage?: { name?: string; status?: string }
}

function storePath(): string {
  return accountFile('cloudflare-preview.json')
}

function emptyConfig(): StoredConfig {
  return {
    accountId: '',
    projectName: DEFAULT_PROJECT,
    tokenEnc: '',
    lastUrl: '',
    updatedAt: null
  }
}

function load(): StoredConfig {
  try {
    const text = readVaultText(storePath())
    if (!text) return emptyConfig()
    const raw = JSON.parse(text) as Partial<StoredConfig>
    return {
      accountId: String(raw.accountId || '').trim(),
      projectName: String(raw.projectName || DEFAULT_PROJECT).trim(),
      tokenEnc: String(raw.tokenEnc || ''),
      lastUrl: String(raw.lastUrl || ''),
      updatedAt: raw.updatedAt ? String(raw.updatedAt) : null
    }
  } catch {
    return emptyConfig()
  }
}

function save(config: StoredConfig): void {
  accountDir()
  writeVaultText(storePath(), JSON.stringify(config, null, 2))
}

function encryptToken(token: string): string {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('当前系统无法加密保存 Cloudflare Token，请正常启动应用后再试')
  }
  return safeStorage.encryptString(token).toString('base64')
}

function decryptToken(tokenEnc: string): string {
  if (!tokenEnc) return ''
  return safeStorage.decryptString(Buffer.from(tokenEnc, 'base64'))
}

function toPublic(config: StoredConfig): CloudflarePreviewConfigPublic {
  return {
    accountId: config.accountId,
    projectName: config.projectName,
    hasToken: Boolean(config.tokenEnc),
    lastUrl: config.lastUrl,
    updatedAt: config.updatedAt
  }
}

function projectName(value: string): string {
  const name = value.trim().toLowerCase()
  if (!/^[a-z0-9](?:[a-z0-9-]{0,56}[a-z0-9])?$/.test(name)) {
    throw new Error('项目名只能用小写字母、数字和连字符，且不能以连字符开头或结尾')
  }
  return name
}

function requireCredentials(): { config: StoredConfig; token: string } {
  const config = load()
  if (!config.accountId) throw new Error('请填写 Cloudflare Account ID')
  const token = decryptToken(config.tokenEnc)
  if (!token) throw new Error('请填写 Cloudflare API Token')
  return { config, token }
}

function errorMessage<T>(body: CloudflareEnvelope<T> | null, fallback: string): string {
  return body?.errors?.map((item) => item.message).filter(Boolean).join('；') || fallback
}

async function request<T>(
  url: string,
  token: string,
  init: RequestInit = {},
  allowNotFound = false
): Promise<T | null> {
  let response: Response
  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(init.headers || {})
      }
    })
  } catch (error) {
    const name = error instanceof Error ? error.name : ''
    if (name === 'AbortError' || name === 'TimeoutError') throw new Error('Cloudflare 请求超时，请检查网络')
    throw error
  }
  if (allowNotFound && response.status === 404) return null
  const body = (await response.json().catch(() => null)) as CloudflareEnvelope<T> | null
  if (!response.ok || !body?.success) {
    throw new Error(errorMessage(body, `Cloudflare API 返回 ${response.status}`))
  }
  return body.result
}

async function accountRequest<T>(
  accountId: string,
  token: string,
  endpoint: string,
  init?: RequestInit,
  allowNotFound = false
): Promise<T | null> {
  return request<T>(
    `${API_BASE}/accounts/${encodeURIComponent(accountId)}${endpoint}`,
    token,
    init,
    allowNotFound
  )
}

async function ensureProject(config: StoredConfig, token: string): Promise<CloudflareProject> {
  const endpoint = `/pages/projects/${encodeURIComponent(config.projectName)}`
  const existing = await accountRequest<CloudflareProject>(
    config.accountId,
    token,
    endpoint,
    undefined,
    true
  )
  if (existing) return existing
  const created = await accountRequest<CloudflareProject>(
    config.accountId,
    token,
    '/pages/projects',
    {
      method: 'POST',
      body: JSON.stringify({ name: config.projectName, production_branch: 'main' })
    }
  )
  if (!created) throw new Error('Cloudflare Pages 项目创建失败')
  return created
}

async function uploadAsset(jwt: string, hash: string, html: string): Promise<void> {
  await request(
    `${API_BASE}/pages/assets/upload`,
    jwt,
    {
      method: 'POST',
      body: JSON.stringify([
        {
          key: hash,
          value: Buffer.from(html, 'utf-8').toString('base64'),
          metadata: { contentType: 'text/html; charset=utf-8' },
          base64: true
        }
      ])
    }
  )
  await request(`${API_BASE}/pages/assets/upsert-hashes`, jwt, {
    method: 'POST',
    body: JSON.stringify({ hashes: [hash] })
  })
}

async function waitDeploymentLive(
  accountId: string,
  token: string,
  projectName: string,
  deploymentId: string
): Promise<void> {
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    const detail = await accountRequest<CloudflareDeploymentDetail>(
      accountId,
      token,
      `/pages/projects/${encodeURIComponent(projectName)}/deployments/${encodeURIComponent(deploymentId)}`
    )
    const stage = detail?.latest_stage
    if (stage?.name === 'deploy' && stage.status === 'success') return
    if (stage?.status === 'failure' || stage?.status === 'canceled') {
      throw new Error('Cloudflare 部署失败，请稍后在控制台查看该次部署')
    }
    await new Promise((resolve) => setTimeout(resolve, 1500))
  }
  throw new Error('Cloudflare 部署超时，链接可能仍是上一版，请过一分钟刷新再试')
}

function normalizePublishDocument(html: string): string {
  const trimmed = html.trim()
  if (/^<!doctype html>/i.test(trimmed)) {
    return trimmed.replace(/^<!doctype html>/i, '<!doctype html>')
  }
  if (/^<html[\s>]/i.test(trimmed)) return `<!doctype html>\n${trimmed}`
  return trimmed
}

function collectPublishFiles(fallbackHtml: string): { path: string; html: string }[] {
  const pages = readPrototypePages().filter((page) => page.html.includes('<'))
  const routes = navFileByName(pages)
  const header = pages.map((page) => siteHeaderHtml(page.html)).find(Boolean) || ''
  const files: { path: string; html: string }[] = []
  for (const page of pages) {
    const own = englishPageFile(page.file || '', page.name)
    const route = own ? `/${own}` : routes.get(page.name) || (page.name === '首页' ? '/index.html' : '')
    if (!route) continue
    const document = normalizePublishDocument(graftSiteHeader(page.html, header, page.name))
    if (Buffer.byteLength(document, 'utf-8') > MAX_ASSET_BYTES) {
      throw new Error(`「${page.name}」超过 25MB（Cloudflare Pages 单个文件上限），无法发布`)
    }
    files.push({ path: route, html: document })
  }
  if (!files.some((file) => file.path === '/index.html')) {
    const document = normalizePublishDocument(fallbackHtml)
    if (Buffer.byteLength(document, 'utf-8') > MAX_ASSET_BYTES) {
      throw new Error('原型页面超过 25MB（Cloudflare Pages 单个文件上限），无法发布')
    }
    files.unshift({ path: '/index.html', html: document })
  }
  return files
}

export function getCloudflarePreviewConfig(): CloudflarePreviewConfigPublic {
  return toPublic(load())
}

export function saveCloudflarePreviewConfig(input: {
  accountId?: string
  projectName?: string
  apiToken?: string
}): CloudflarePreviewConfigPublic {
  const previous = load()
  const token = String(input.apiToken || '').trim()
  const next: StoredConfig = {
    ...previous,
    accountId: String(input.accountId || '').trim(),
    projectName: projectName(String(input.projectName || DEFAULT_PROJECT)),
    tokenEnc: token ? encryptToken(token) : previous.tokenEnc,
    updatedAt: new Date().toISOString()
  }
  if (!next.accountId) throw new Error('请填写 Cloudflare Account ID')
  if (!next.tokenEnc) throw new Error('请填写 Cloudflare API Token')
  save(next)
  return toPublic(next)
}

export async function testCloudflarePreviewConnection(): Promise<{ message: string }> {
  const { config, token } = requireCredentials()
  await accountRequest<unknown>(
    config.accountId,
    token,
    '/pages/projects?per_page=1'
  )
  return { message: 'Cloudflare Pages 连接正常' }
}

export async function publishCloudflarePrototype(html: string): Promise<{
  url: string
  deploymentId: string
  projectName: string
  contentVersion: string
}> {
  const files = collectPublishFiles(html)
  if (!files.length || !files.some((file) => /<html[\s>]/i.test(file.html) || /<!doctype html>/i.test(file.html))) {
    throw new Error('没有获取到可发布的原型页面')
  }
  const { config, token } = requireCredentials()
  await ensureProject(config, token)
  const uploadToken = await accountRequest<{ jwt: string }>(
    config.accountId,
    token,
    `/pages/projects/${encodeURIComponent(config.projectName)}/upload-token`
  )
  if (!uploadToken?.jwt) throw new Error('Cloudflare 没有返回上传凭据')

  const manifest: Record<string, string> = {}
  const uploaded = new Set<string>()
  for (const file of files) {
    const hash = createHash('md5').update(file.html).digest('hex')
    manifest[file.path] = hash
    if (uploaded.has(hash)) continue
    uploaded.add(hash)
    await uploadAsset(uploadToken.jwt, hash, file.html)
  }
  const versionSource = files.map((file) => `${file.path}:${manifest[file.path]}`).join('\n')
  const contentVersion = createHash('md5').update(versionSource).digest('hex').slice(0, 8)

  const form = new FormData()
  form.append('manifest', JSON.stringify(manifest))
  form.append('branch', PRODUCTION_BRANCH)
  form.append('commit_dirty', 'false')
  form.append('commit_hash', createHash('sha1').update(versionSource).digest('hex'))
  form.append('commit_message', `Jianzhan prototype ${contentVersion}`)

  const deployment = await accountRequest<CloudflareDeployment>(
    config.accountId,
    token,
    `/pages/projects/${encodeURIComponent(config.projectName)}/deployments`,
    { method: 'POST', body: form }
  )
  if (!deployment?.id) throw new Error('Cloudflare 没有返回部署结果')

  await waitDeploymentLive(config.accountId, token, config.projectName, deployment.id)

  const base = `https://${config.projectName}.pages.dev`
  const url = `${base}?v=${contentVersion}`

  config.lastUrl = url
  config.updatedAt = new Date().toISOString()
  save(config)
  return {
    url,
    deploymentId: deployment.id,
    projectName: config.projectName,
    contentVersion
  }
}

export async function deleteCloudflareTestProject(): Promise<{ deleted: boolean }> {
  const { config, token } = requireCredentials()
  const endpoint = `/pages/projects/${encodeURIComponent(config.projectName)}`
  const existing = await accountRequest<CloudflareProject>(
    config.accountId,
    token,
    endpoint,
    undefined,
    true
  )
  if (existing) {
    await accountRequest(config.accountId, token, endpoint, { method: 'DELETE' })
  }
  config.lastUrl = ''
  config.updatedAt = new Date().toISOString()
  save(config)
  return { deleted: Boolean(existing) }
}

export function clearCloudflarePreviewConfig(): CloudflarePreviewConfigPublic {
  try {
    fs.rmSync(storePath(), { force: true })
  } catch {
    // Reading an empty config is safe even if cleanup was already done.
  }
  return toPublic(emptyConfig())
}
