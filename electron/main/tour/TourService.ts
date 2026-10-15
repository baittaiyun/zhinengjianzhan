import fs from 'fs'
import path from 'path'
import { app } from 'electron'

/** 每个手机号自己的首次引导。换账号要重新看。 */
export type TourState = {
  completed: boolean
  completedAt: string | null
}

type TourFile = {
  seen: Record<string, string>
}

function storePath(): string {
  return path.join(app.getPath('userData'), 'tour.json')
}

function read(): TourFile {
  try {
    const raw = JSON.parse(fs.readFileSync(storePath(), 'utf8')) as { seen?: Record<string, string> }
    const seen = raw && typeof raw.seen === 'object' && raw.seen ? raw.seen : {}
    return { seen }
  } catch {
    return { seen: {} }
  }
}

function write(file: TourFile): void {
  fs.mkdirSync(path.dirname(storePath()), { recursive: true })
  fs.writeFileSync(storePath(), JSON.stringify(file, null, 2), 'utf8')
}

function keyOf(phone: string): string {
  return phone.trim()
}

export const TourService = {
  get(phone: string): TourState {
    const at = read().seen[keyOf(phone)]
    return { completed: Boolean(at), completedAt: at || null }
  },

  complete(phone: string): TourState {
    const key = keyOf(phone)
    if (!key) return { completed: false, completedAt: null }
    const file = read()
    const at = new Date().toISOString()
    file.seen[key] = at
    write(file)
    return { completed: true, completedAt: at }
  },

  reset(): TourState {
    try {
      fs.rmSync(storePath(), { force: true })
    } catch {
      /* ignore */
    }
    return { completed: false, completedAt: null }
  }
}
