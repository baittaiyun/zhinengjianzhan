import fs from 'fs'
import path from 'path'
import { app } from 'electron'
import type { CoreEnvId } from './types'

type EnvStore = {
  selectedId: CoreEnvId | null
  paths: Partial<Record<CoreEnvId, string>>
}

function storePath(): string {
  return path.join(app.getPath('userData'), 'environment.json')
}

function empty(): EnvStore {
  return { selectedId: null, paths: {} }
}

/** 旧版建站智脑存的环境选择，新版第一次读时搬过来 */
function legacyPath(): string {
  return path.join(path.dirname(app.getPath('userData')), 'jianzhan-zhiniao', 'environment.json')
}

export function loadEnvStore(): EnvStore {
  const legacy = !fs.existsSync(storePath()) && legacyPath() !== storePath() && fs.existsSync(legacyPath())
  try {
    const raw = JSON.parse(fs.readFileSync(legacy ? legacyPath() : storePath(), 'utf-8')) as Partial<EnvStore>
    const selectedId = raw.selectedId === 'bt' || raw.selectedId === 'xp' ? raw.selectedId : null
    const store = { selectedId, paths: raw.paths && typeof raw.paths === 'object' ? raw.paths : {} }
    if (legacy) saveEnvStore(store)
    return store
  } catch {
    return empty()
  }
}

function saveEnvStore(next: EnvStore): void {
  fs.mkdirSync(app.getPath('userData'), { recursive: true })
  fs.writeFileSync(storePath(), JSON.stringify(next, null, 2), 'utf-8')
}

export function getSelectedEnv(): CoreEnvId | null {
  return loadEnvStore().selectedId
}

export function setSelectedEnv(id: CoreEnvId | null): void {
  const cur = loadEnvStore()
  cur.selectedId = id
  saveEnvStore(cur)
}

export function getStoredEnvPath(id: CoreEnvId): string | null {
  const value = loadEnvStore().paths[id]
  return value ? value : null
}

export function setStoredEnvPath(id: CoreEnvId, dir: string): void {
  const cur = loadEnvStore()
  cur.paths[id] = dir
  saveEnvStore(cur)
}
