export type ReleaseNotes = {
  added: string[]
  improved: string[]
  fixed: string[]
}

export type ReleaseCard = {
  id: number
  version: string
  published: string
  force: boolean
  sha256: string
  size: number
  url: string
  withdrawn: boolean
  newer: boolean
  notes: ReleaseNotes
}

export type UpgradeSnapshot = {
  packaged: boolean
  current: string
  offline: boolean
  message: string
  /** 柏态云不让这一版继续用时的提示（空串 = 正常） */
  blocked: string
  latest: ReleaseCard | null
  history: ReleaseCard[]
}

export type UpgradeProgress = {
  percent: number
  message: string
}

export type UpgradeGate = {
  force: boolean
  blocked: string
}

export function emptyUpgrade(current = '0.0.0', packaged = false): UpgradeSnapshot {
  return {
    packaged,
    current,
    offline: false,
    message: '',
    blocked: '',
    latest: null,
    history: []
  }
}

export function asNotes(raw: unknown): ReleaseNotes {
  const row = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const lines = (value: unknown) =>
    Array.isArray(value) ? value.map((item) => String(item)).filter((item) => item !== '') : []
  return {
    added: lines(row.added),
    improved: lines(row.improved),
    fixed: lines(row.fixed)
  }
}

export function asCard(raw: unknown): ReleaseCard | null {
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Record<string, unknown>
  const version = String(row.version || '')
  if (!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version)) return null
  const url = String(row.url || '')
  return {
    id: Number(row.id) || 0,
    version,
    published: String(row.published || ''),
    force: Boolean(row.force),
    sha256: String(row.sha256 || '').toLowerCase(),
    size: Number(row.size) || 0,
    url: /^https?:\/\/\S+$/i.test(url) ? url : '',
    withdrawn: Boolean(row.withdrawn),
    newer: Boolean(row.newer),
    notes: asNotes(row.notes)
  }
}
