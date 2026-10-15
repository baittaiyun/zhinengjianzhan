import { getMainWindow } from '../win'

export type DevWork = {
  coding: boolean
  file: string
  files: string[]
  note: string
  done?: boolean
}

export function emitDevWork(work: DevWork): void {
  getMainWindow()?.webContents.send('jz:build:devWork', work)
}
