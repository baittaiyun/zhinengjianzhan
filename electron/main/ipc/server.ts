import { ipcMain } from 'electron'
import { lookupLocalAddress } from '../server/local-address'
import { listServers, removeServer, saveServer, testServer } from '../server/ServerService'

function ok<T>(data: T): { ok: true; data: T } {
  return { ok: true, data }
}

function fail(code: string, message: string): { ok: false; code: string; message: string } {
  return { ok: false, code, message }
}

export function registerServerIpc(): void {
  ipcMain.handle('jz:server:list', () => ok(listServers()))

  ipcMain.handle('jz:server:save', async (_e, payload?: { id?: string; name?: string; prompt?: string }) => {
    try {
      return ok(
        await saveServer({
          id: payload?.id,
          name: String(payload?.name || ''),
          prompt: String(payload?.prompt || '')
        })
      )
    } catch (error) {
      return fail('SERVER_SAVE_FAIL', error instanceof Error ? error.message : String(error))
    }
  })

  ipcMain.handle('jz:server:remove', (_e, payload?: { id?: string }) => {
    const id = String(payload?.id || '')
    if (!id) return fail('INVALID', '缺少服务器')
    return ok(removeServer(id))
  })

  ipcMain.handle('jz:server:localAddress', async () => {
    try {
      return ok(await lookupLocalAddress())
    } catch (error) {
      return fail('LOCAL_ADDRESS_FAIL', error instanceof Error ? error.message : String(error))
    }
  })

  ipcMain.handle('jz:server:test', async (_e, payload?: { id?: string }) => {
    try {
      return ok(await testServer(String(payload?.id || '')))
    } catch (error) {
      return fail('SERVER_TEST_FAIL', error instanceof Error ? error.message : String(error))
    }
  })
}
