import { getMainWindow } from '../win'

export type ProtoPageWork = { name: string; state: 'wait' | 'writing' | 'shown' | 'stale' }
export type ProtoImageWork = { page: string; done: number; total: number; state: 'wait' | 'drawing' | 'done' }

export type ProtoWork = {
  pages: ProtoPageWork[]
  images: ProtoImageWork[]
  coding: boolean
  step?: string
  page?: { name: string; html: string }
}

export function emitProtoWork(work: ProtoWork): void {
  getMainWindow()?.webContents.send('jz:build:protoWork', work)
}
