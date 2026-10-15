import { ipcMain } from 'electron'
import { checkDeploy, listDeploys, runDeploy } from '../deploy/DeployService'

export function registerDeployIpc(): void {
  ipcMain.handle('jz:deploy:check', async (_e, payload?: { serverId?: string }) => {
    try {
      return { ok: true, data: await checkDeploy(String(payload?.serverId || '')) }
    } catch (error) {
      return { ok: false, code: 'DEPLOY_CHECK_FAIL', message: error instanceof Error ? error.message : String(error) }
    }
  })
  ipcMain.handle('jz:deploy:last', async () => {
    try {
      return { ok: true, data: listDeploys() }
    } catch (error) {
      return { ok: false, code: 'DEPLOY_LAST_FAIL', message: error instanceof Error ? error.message : String(error) }
    }
  })
  ipcMain.handle('jz:deploy:run', async (e, payload?: { serverId?: string; domain?: string }) => {
    try {
      const data = await runDeploy(String(payload?.serverId || ''), String(payload?.domain || ''), (steps) => {
        if (!e.sender.isDestroyed()) e.sender.send('jz:deploy:progress', steps)
      })
      return { ok: true, data }
    } catch (error) {
      return { ok: false, code: 'DEPLOY_FAIL', message: error instanceof Error ? error.message : String(error) }
    }
  })
}
