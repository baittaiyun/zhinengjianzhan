import { accountDir, accountFile } from '../auth/userScope'
import { deployedSites } from '../deploy/DeployService'
import { readVaultText, writeVaultText } from '../auth/VaultService'
import {
  createSiteSession,
  openSiteSession,
  openSiteSessionAsync,
  peekSiteSession,
  removeSiteSession,
  type BuildPhase
} from '../agent/buildSession'
import { AuthService } from '../auth/AuthService'
import { cardShotDataUrl } from './siteCardShot'

export type StubSite = {
  id: string
  name: string
  status: 'online' | 'dev' | 'draft'
  statusLabel: string
  line1: string
  line2: string
  domain: string
  primary: 'enter' | 'continue' | 'visit'
  owned?: boolean
  shot?: string
}

export type SiteQuota = {
  used: number
  limit: number | null
  reached: boolean
  plan: string
}

type UserSiteRecord = {
  id: string
  createdAt: string
  updatedAt: string
  name?: string
}

type SitesFile = {
  currentId: string | null
  items: UserSiteRecord[]
}

function indexPath(): string {
  return accountFile('sites.json')
}

function emptyIndex(): SitesFile {
  return { currentId: null, items: [] }
}

function loadIndex(): SitesFile {
  try {
    const text = readVaultText(indexPath())
    if (!text) return emptyIndex()
    const raw = JSON.parse(text) as Partial<SitesFile>
    return {
      currentId: raw.currentId ? String(raw.currentId) : null,
      items: Array.isArray(raw.items) ? raw.items : []
    }
  } catch {
    return emptyIndex()
  }
}

function saveIndex(file: SitesFile): void {
  accountDir()
  writeVaultText(indexPath(), JSON.stringify(file, null, 2))
}

function phaseMeta(phase: BuildPhase): Pick<StubSite, 'status' | 'statusLabel' | 'line2' | 'primary'> {
  if (phase === 'proto') {
    return { status: 'draft', statusLabel: '本地 · 原型', line2: '原型预览中', primary: 'continue' }
  }
  if (phase === 'dev') {
    return { status: 'dev', statusLabel: '本地 · 开发中', line2: 'AI 正在开发', primary: 'enter' }
  }
  if (phase === 'deploy') {
    return { status: 'dev', statusLabel: '本地 · 待上线', line2: '等待上线', primary: 'enter' }
  }
  return { status: 'draft', statusLabel: '本地 · 草稿', line2: '需求对话中', primary: 'continue' }
}

function formatDay(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${month}-${day}`
}

function countColumns(columns: { name: string; children?: { name: string }[] }[]): number {
  return columns.reduce((total, item) => total + 1 + (item.children?.length || 0), 0)
}

function toCard(record: UserSiteRecord): StubSite {
  const session = peekSiteSession(record.id)
  const name = record.name?.trim() || session.panel.brand.trim() || '未命名站点'
  const industry = session.panel.industry.trim()
  const columns = countColumns(session.panel.columns)
  const day = formatDay(record.updatedAt)
  const root = session.localSite?.root
  const live = root ? deployedSites().find((row) => row.siteRoot === root) : undefined
  const meta: Pick<StubSite, 'status' | 'statusLabel' | 'line2' | 'primary'> = live
    ? { status: 'online', statusLabel: '线上', line2: `已上线 ${live.domain}`, primary: 'enter' }
    : phaseMeta(session.phase)
  return {
    id: record.id,
    name,
    ...meta,
    line1: industry ? `${industry} · ${columns} 个栏目` : `本机 · ${columns} 个栏目`,
    line2: day ? `${meta.line2} · ${day}` : meta.line2,
    domain: live?.domain || '',
    owned: true,
    shot: cardShotDataUrl(record.id)
  }
}

function bumpRecord(id: string): UserSiteRecord | null {
  const file = loadIndex()
  const item = file.items.find((row) => row.id === id)
  if (!item) return null
  item.updatedAt = new Date().toISOString()
  file.items = [item, ...file.items.filter((row) => row.id !== id)]
  file.currentId = id
  saveIndex(file)
  return item
}

function newId(): string {
  return `s-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

export const SiteService = {
  list(): StubSite[] {
    return loadIndex().items.map(toCard)
  },

  get(id: string): StubSite | null {
    const owned = loadIndex().items.find((item) => item.id === id)
    return owned ? toCard(owned) : null
  },

  currentId(): string | null {
    return loadIndex().currentId
  },

  current(): StubSite | null {
    const id = loadIndex().currentId
    return id ? this.get(id) : null
  },

  quota(): SiteQuota {
    const used = loadIndex().items.length
    const limit = AuthService.siteCap()
    return {
      used,
      limit,
      reached: limit !== null && used >= limit,
      plan: AuthService.planName()
    }
  },

  quotaMessage(): string {
    if (AuthService.trialEnded()) return '体验时间已结束，请升级套餐'
    const quota = this.quota()
    if (!quota.reached) return ''
    if (quota.limit === null) return '无法新建站点'
    return `${quota.plan}最多 ${quota.limit} 个站点，请升级套餐或删除不用的站。`
  },

  create(): StubSite | null {
    if (this.quota().reached) return null
    const now = new Date().toISOString()
    const record: UserSiteRecord = { id: newId(), createdAt: now, updatedAt: now }
    createSiteSession(record.id)
    const file = loadIndex()
    file.items.unshift(record)
    file.currentId = record.id
    saveIndex(file)
    return toCard(record)
  },

  async open(id: string): Promise<StubSite | null> {
    if (!loadIndex().items.some((item) => item.id === id)) return null
    await openSiteSessionAsync(id)
    bumpRecord(id)
    return this.get(id)
  },

  /** 对话和表单已自动落盘；这里记下草稿名，并把当前站顶到列表前面。 */
  touch(id?: string, name?: string): StubSite | null {
    const target = id || loadIndex().currentId
    if (!target || !this.get(target)) return null
    const file = loadIndex()
    const item = file.items.find((row) => row.id === target)
    if (!item) return null
    item.updatedAt = new Date().toISOString()
    if (name !== undefined) {
      const trimmed = name.trim()
      if (trimmed) item.name = trimmed
      else delete item.name
    }
    file.items = [item, ...file.items.filter((row) => row.id !== target)]
    file.currentId = target
    saveIndex(file)
    return this.get(target)
  },

  async openCurrent(): Promise<StubSite | null> {
    const file = loadIndex()
    if (file.currentId && file.items.some((item) => item.id === file.currentId)) {
      return this.open(file.currentId)
    }
    if (file.items[0]) return this.open(file.items[0].id)
    return null
  },

  remove(id: string): boolean {
    const file = loadIndex()
    const next = file.items.filter((item) => item.id !== id)
    if (next.length === file.items.length) return false
    file.items = next
    if (file.currentId === id) file.currentId = next[0]?.id || null
    saveIndex(file)
    removeSiteSession(id)
    if (file.currentId) openSiteSession(file.currentId)
    return true
  }
}
