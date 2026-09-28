import { ipcMain } from 'electron'
import { readWorkspaceFile, writeWorkspaceFile } from '../workspace/fs-safe'
import { getDevWorkspaceRoot } from '../workspace/WorkspaceStore'

export type IpcOk<T> = { ok: true; data: T }
export type IpcFail = { ok: false; code: string; message: string }
export type IpcResult<T> = IpcOk<T> | IpcFail

function ok<T>(data: T): IpcOk<T> {
  return { ok: true, data }
}

function fail(code: string, message: string): IpcFail {
  return { ok: false, code, message }
}

export function registerWorkspaceIpc(): void {
  ipcMain.handle('jz:workspace:getPath', () => ok({ path: getDevWorkspaceRoot() }))

  ipcMain.handle('jz:workspace:read', (_e, payload: { path?: string }) => {
    const rel = String(payload?.path || '').replace(/\\/g, '/')
    if (!rel) return fail('INVALID', '缺少文件路径')
    try {
      const content = readWorkspaceFile(getDevWorkspaceRoot(), rel)
      return ok({ path: rel, content })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (message === 'NOT_FOUND') return fail('NOT_FOUND', '文件不存在')
      return fail('READ_FAIL', message)
    }
  })

  ipcMain.handle('jz:workspace:write', (_e, payload: { path?: string; content?: string }) => {
    const rel = String(payload?.path || '').replace(/\\/g, '/')
    if (!rel) return fail('INVALID', '缺少文件路径')
    try {
      const written = writeWorkspaceFile(getDevWorkspaceRoot(), rel, String(payload?.content ?? ''))
      return ok({ path: written })
    } catch (error) {
      return fail('WRITE_FAIL', error instanceof Error ? error.message : String(error))
    }
  })
}
