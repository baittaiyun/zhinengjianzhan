import { ipcMain } from 'electron'
import { getMainWindow } from '../win'
import { gate, install, snapshot } from '../upgrade/UpgradeService'

function fail(message: string) {
  return { ok: false as const, code: 'UPGRADE', message }
}

export function registerUpgradeIpc(): void {
  ipcMain.handle('jz:upgrade:snapshot', async (_e, payload?: { refresh?: boolean }) => {
    try {
      return { ok: true as const, data: await snapshot(Boolean(payload?.refresh)) }
    } catch (error) {
      return fail(error instanceof Error ? error.message : '暂时连不上柏态云')
    }
  })

  ipcMain.handle('jz:upgrade:gate', async () => {
    try {
      return { ok: true as const, data: await gate() }
    } catch {
      return { ok: true as const, data: { force: false } }
    }
  })

  ipcMain.handle('jz:upgrade:install', async (_e, payload?: { id?: number }) => {
    const win = getMainWindow()
    try {
      await install(Number(payload?.id || 0), (progress) => {
        if (!win?.isDestroyed()) win?.webContents.send('jz:upgrade:progress', progress)
      })
      return { ok: true as const, data: true }
    } catch (error) {
      return fail(error instanceof Error ? error.message : '没有装上')
    }
  })
}
