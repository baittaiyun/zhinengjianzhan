import { ipcMain, shell } from 'electron'
import fs from 'fs'
import { getMainWindow } from '../win'
import {
  detectForUi,
  getCoreItem,
  getInstallUrl,
  installEnv,
  listInstallDrives,
  selectEnv,
  type UiEnvId
} from '../localenv/LocalEnvService'
import type { EnvDrive } from '../localenv/types'

export type IpcOk<T> = { ok: true; data: T }
export type IpcFail = { ok: false; code: string; message: string }

function ok<T>(data: T): IpcOk<T> {
  return { ok: true, data }
}

function fail(code: string, message: string): IpcFail {
  return { ok: false, code, message }
}

function parseUiId(raw: unknown): UiEnvId | null {
  return raw === 'phpstudy' || raw === 'bt-win' || raw === 'flyenv' ? raw : null
}

function parseDrive(raw: unknown): EnvDrive | null {
  return raw === 'C' || raw === 'D' || raw === 'E' ? raw : null
}

export function registerLocalEnvIpc(): void {
  ipcMain.handle('jz:localenv:detect', async (_e, payload?: { force?: boolean }) => {
    try {
      return ok(await detectForUi(Boolean(payload?.force)))
    } catch (error) {
      return fail('LOCALENV_DETECT_FAIL', error instanceof Error ? error.message : String(error))
    }
  })

  ipcMain.handle('jz:localenv:select', async (_e, payload?: { id?: string }) => {
    const id = parseUiId(payload?.id)
    if (!id) return fail('INVALID', '未知环境')
    try {
      return ok(await selectEnv(id))
    } catch (error) {
      return fail('LOCALENV_SELECT_FAIL', error instanceof Error ? error.message : String(error))
    }
  })

  ipcMain.handle('jz:localenv:openInstall', async (_e, payload?: { id?: string }) => {
    const id = parseUiId(payload?.id)
    if (!id) return fail('INVALID', '未知环境')
    await shell.openExternal(getInstallUrl(id))
    return ok(true)
  })

  ipcMain.handle('jz:localenv:listDrives', () => ok({ drives: listInstallDrives() }))

  ipcMain.handle('jz:localenv:install', async (_e, payload?: { id?: string; drive?: string }) => {
    const id = parseUiId(payload?.id)
    const drive = parseDrive(payload?.drive)
    if (!id) return fail('INVALID', '未知环境')
    if (!drive) return fail('INVALID', '请选择 C、D 或 E 盘')
    const win = getMainWindow()
    try {
      const result = await installEnv(id, drive, (progress) => {
        win?.webContents.send('jz:localenv:installProgress', progress)
      })
      return ok(result)
    } catch (error) {
      return fail('LOCALENV_INSTALL_FAIL', error instanceof Error ? error.message : String(error))
    }
  })

  ipcMain.handle('jz:localenv:openPath', async (_e, payload?: { id?: string }) => {
    const id = parseUiId(payload?.id)
    if (!id) return fail('INVALID', '未知环境')
    const item = await getCoreItem(id)
    if (!item?.installPath) return fail('NOT_INSTALLED', '还没有安装目录')
    await shell.openPath(item.installPath)
    return ok(true)
  })

  ipcMain.handle('jz:localenv:openPanel', async (_e, payload?: { id?: string }) => {
    const id = parseUiId(payload?.id)
    if (!id) return fail('INVALID', '未知环境')
    const item = await getCoreItem(id)
    if (item?.panelUrl && /^https?:\/\/127\.0\.0\.1:\d+$/.test(item.panelUrl)) {
      await shell.openExternal(item.panelUrl)
      return ok(true)
    }
    if (item?.launchPath && fs.existsSync(item.launchPath)) {
      await shell.openPath(item.launchPath)
      return ok(true)
    }
    return fail('NO_PANEL', '未找到本机面板地址，请先启动宝塔或小皮')
  })
}
