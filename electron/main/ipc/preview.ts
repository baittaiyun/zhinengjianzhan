import { ipcMain } from 'electron'
import {
  clearCloudflarePreviewConfig,
  deleteCloudflareTestProject,
  getCloudflarePreviewConfig,
  publishCloudflarePrototype,
  saveCloudflarePreviewConfig,
  testCloudflarePreviewConnection
} from '../preview/CloudflarePreviewService'

function ok<T>(data: T): { ok: true; data: T } {
  return { ok: true, data }
}

function fail(code: string, error: unknown): { ok: false; code: string; message: string } {
  return {
    ok: false,
    code,
    message: error instanceof Error ? error.message : String(error)
  }
}

export function registerPreviewIpc(): void {
  ipcMain.handle('jz:preview:config', () => ok(getCloudflarePreviewConfig()))

  ipcMain.handle(
    'jz:preview:saveConfig',
    (_e, payload?: { accountId?: string; projectName?: string; apiToken?: string }) => {
      try {
        return ok(saveCloudflarePreviewConfig(payload || {}))
      } catch (error) {
        return fail('PREVIEW_CONFIG_SAVE_FAIL', error)
      }
    }
  )

  ipcMain.handle('jz:preview:test', async () => {
    try {
      return ok(await testCloudflarePreviewConnection())
    } catch (error) {
      return fail('PREVIEW_CONNECTION_FAIL', error)
    }
  })

  ipcMain.handle('jz:preview:publish', async (_e, payload?: { html?: string }) => {
    try {
      return ok(await publishCloudflarePrototype(String(payload?.html || '')))
    } catch (error) {
      return fail('PREVIEW_PUBLISH_FAIL', error)
    }
  })

  ipcMain.handle('jz:preview:deleteProject', async () => {
    try {
      return ok(await deleteCloudflareTestProject())
    } catch (error) {
      return fail('PREVIEW_DELETE_FAIL', error)
    }
  })

  ipcMain.handle('jz:preview:clearConfig', () => {
    try {
      return ok(clearCloudflarePreviewConfig())
    } catch (error) {
      return fail('PREVIEW_CONFIG_CLEAR_FAIL', error)
    }
  })
}
