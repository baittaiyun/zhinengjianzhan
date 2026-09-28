import fs from 'fs'
import path from 'path'
import { app } from 'electron'

/** stub：首次箭头引导是否已完成 */
export type TourState = {
  completed: boolean
  completedAt: string | null
}

const DEFAULT: TourState = {
  completed: false,
  completedAt: null
}

function storePath(): string {
  return path.join(app.getPath('userData'), 'tour.json')
}

function read(): TourState {
  try {
    const raw = fs.readFileSync(storePath(), 'utf8')
    return { ...DEFAULT, ...JSON.parse(raw) }
  } catch {
    return { ...DEFAULT }
  }
}

function write(state: TourState): TourState {
  fs.mkdirSync(path.dirname(storePath()), { recursive: true })
  fs.writeFileSync(storePath(), JSON.stringify(state, null, 2), 'utf8')
  return state
}

export const TourService = {
  get(): TourState {
    return read()
  },

  complete(): TourState {
    return write({ completed: true, completedAt: new Date().toISOString() })
  },

  reset(): TourState {
    try {
      fs.rmSync(storePath(), { force: true })
    } catch {
      /* ignore */
    }
    return { ...DEFAULT }
  }
}
