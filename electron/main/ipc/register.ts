import { ipcMain, shell } from 'electron'
import { AuthService } from '../auth/AuthService'
import { SiteService } from '../sites/SiteService'
import { BuildFlowService, type BuildPhase } from '../build/BuildFlowService'
import { getMainWindow } from '../win'
import { PRODUCT_NAME } from '../product'
import { VersionService, type CompareKind } from '../workspace/VersionService'
import { registerWorkspaceIpc } from './workspace'
import { registerLocalEnvIpc } from './localenv'
import { registerServerIpc } from './server'
import { registerPreviewIpc } from './preview'
import { TourService } from '../tour/TourService'
import { sendBuildChat, pingModelSlot } from '../agent/needChatService'
import { startProtoChat, repairProtoPages } from '../build/ProtoDesignService'
import {
  appendNeedChange,
  messagesForUi,
  readPanel,
  readPrototypeHtml,
  readPrototypePages,
  editSelectedSwatch,
  updatePaletteSwatch,
  upsertPrototypePage,
  writePanel,
  type BuildChatPhase,
  type NeedPanelState
} from '../agent/buildSession'
import { listModelSlots, saveModelSlot, type ModelSlotId } from '../model/ModelConfigService'

function ok<T>(data: T): { ok: true; data: T } {
  return { ok: true, data }
}

function fail(message: string, code = 'error'): { ok: false; code: string; message: string } {
  return { ok: false, code, message }
}

export function registerIpc(): void {
  ipcMain.handle('window:minimize', () => {
    getMainWindow()?.minimize()
    return ok(true)
  })
  ipcMain.handle('window:toggleMaximize', () => {
    const win = getMainWindow()
    if (!win) return ok(false)
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
    return ok(true)
  })
  ipcMain.handle('window:close', () => {
    getMainWindow()?.close()
    return ok(true)
  })

  ipcMain.handle('shell:openExternal', (_e, payload: { url?: string }) => {
    const url = String(payload?.url || '')
    if (!/^https?:\/\//i.test(url)) return ok(false)
    return shell.openExternal(url).then(() => ok(true))
  })

  ipcMain.handle('jz:auth:login', (_e, payload: { phone?: string }) => {
    const user = AuthService.login(String(payload?.phone || ''))
    return ok(user)
  })
  ipcMain.handle('jz:auth:logout', () => {
    AuthService.logout()
    return ok(true)
  })
  ipcMain.handle('jz:auth:session', () => ok(AuthService.session()))
  ipcMain.handle('jz:auth:updateProfile', (_e, payload) => ok(AuthService.updateProfile(payload || {})))

  ipcMain.handle('jz:sites:list', async () => {
    const { refreshCardShots } = await import('../sites/siteCardShot')
    await refreshCardShots(SiteService.list().map((site) => site.id))
    return ok(SiteService.list())
  })
  ipcMain.handle('jz:sites:get', (_e, payload: { id?: string }) => ok(SiteService.get(String(payload?.id || ''))))
  ipcMain.handle('jz:sites:current', () => ok(SiteService.current()))
  ipcMain.handle('jz:sites:create', () => {
    const site = SiteService.create()
    return site ? ok(site) : fail(SiteService.quotaMessage() || '无法新建站点')
  })
  ipcMain.handle('jz:sites:quota', () => ok(SiteService.quota()))
  ipcMain.handle('jz:sites:open', (_e, payload: { id?: string }) => {
    const id = String(payload?.id || '')
    if (!id) return ok(SiteService.openCurrent())
    const site = SiteService.open(id)
    return site ? ok(site) : fail('没有这个站点')
  })
  ipcMain.handle('jz:sites:openCurrent', () => {
    const site = SiteService.openCurrent()
    return site ? ok(site) : fail(SiteService.quotaMessage() || '还没有站点')
  })
  ipcMain.handle('jz:sites:touch', (_e, payload: { id?: string; name?: string }) => {
    const site = SiteService.touch(
      payload?.id ? String(payload.id) : undefined,
      typeof payload?.name === 'string' ? payload.name : undefined
    )
    return site ? ok(site) : fail('还没有可保存的站点')
  })
  ipcMain.handle('jz:sites:remove', (_e, payload: { id?: string }) => {
    const id = String(payload?.id || '')
    if (!id) return fail('没有这个站点')
    if (!SiteService.remove(id)) return fail('没有这个站点')
    return ok(true)
  })

  ipcMain.handle('jz:versions:list', (_e, payload: { siteId?: string }) => {
    return ok(VersionService.list(String(payload?.siteId || '')))
  })
  ipcMain.handle(
    'jz:versions:diff',
    (_e, payload: { siteId?: string; versionId?: string; compare?: CompareKind }) => {
      const compare: CompareKind =
        payload?.compare === 'snap-online' || payload?.compare === 'snap-local'
          ? payload.compare
          : 'local-online'
      return ok(
        VersionService.diff(String(payload?.siteId || ''), String(payload?.versionId || ''), compare)
      )
    }
  )
  ipcMain.handle('jz:versions:rollback', (_e, payload: { siteId?: string; versionId?: string }) => {
    return ok(VersionService.rollback(String(payload?.siteId || ''), String(payload?.versionId || '')))
  })

  ipcMain.handle('jz:build:getPhase', () => ok(BuildFlowService.getPhase()))
  ipcMain.handle('jz:build:setPhase', (_e, payload: { phase: BuildPhase }) => {
    return ok(BuildFlowService.setPhase(payload.phase))
  })
  ipcMain.handle('jz:build:messages', (_e, payload: { phase?: BuildChatPhase }) => {
    const phase = payload?.phase === 'proto' ? 'proto' : 'need'
    return ok(messagesForUi(phase))
  })
  ipcMain.handle('jz:build:panel', () => ok(readPanel()))
  ipcMain.handle('jz:build:savePanel', (_e, payload: { panel?: NeedPanelState }) => {
    if (!payload?.panel) return ok(readPanel())
    return ok(writePanel(payload.panel))
  })
  ipcMain.handle(
    'jz:build:updatePalette',
    (
      _e,
      payload: { phase?: BuildChatPhase; messageId?: string; paletteId?: string; label?: string; color?: string }
    ) => {
      const phase = payload?.phase === 'proto' ? 'proto' : 'need'
      updatePaletteSwatch(
        phase,
        String(payload?.messageId || ''),
        String(payload?.paletteId || ''),
        String(payload?.label || ''),
        String(payload?.color || '')
      )
      return ok(readPanel())
    }
  )
  ipcMain.handle('jz:build:updateSelectedSwatch', (_e, payload: { label?: string; color?: string }) => {
    editSelectedSwatch(String(payload?.label || ''), String(payload?.color || ''))
    return ok(readPanel())
  })
  ipcMain.handle('jz:build:chat', async (_e, payload: { phase?: BuildChatPhase; text?: string; files?: { name?: string; data?: string }[] }) => {
    const phase = payload?.phase === 'proto' ? 'proto' : 'need'
    const files = Array.isArray(payload?.files)
      ? payload.files
          .filter((file) => file && typeof file.data === 'string' && file.data)
          .map((file) => ({ name: String(file.name || ''), data: String(file.data) }))
      : []
    try {
      return ok(await sendBuildChat(phase, String(payload?.text || ''), files))
    } catch (error) {
      return fail(error instanceof Error ? error.message : '发送失败')
    }
  })
  ipcMain.handle('jz:build:prototypeHtml', () => ok(readPrototypeHtml()))
  ipcMain.handle('jz:build:prototypePages', () => ok(readPrototypePages()))
  ipcMain.handle(
    'jz:build:savePrototypePage',
    (_e, payload: { name?: string; html?: string; changeLine?: string }) => {
      const name = String(payload?.name || '').trim()
      const html = String(payload?.html || '')
      const changeLine = String(payload?.changeLine || '').trim()
      if (!name) return fail('缺少页面名')
      if (!html.includes('<')) return fail('HTML 不完整')
      const pages = upsertPrototypePage(name, html)
      if (changeLine) appendNeedChange('proto', changeLine)
      return ok({ pages, panel: readPanel() })
    }
  )
  ipcMain.handle('jz:build:appendNeedChange', (_e, payload: { kind?: string; line?: string }) => {
    const kind = payload?.kind === 'dev' ? 'dev' : 'proto'
    const line = String(payload?.line || '').trim()
    if (!line) return fail('缺少变动说明')
    return ok(appendNeedChange(kind, line))
  })
  ipcMain.handle('jz:build:startProto', async () => {
    try {
      return ok(await startProtoChat())
    } catch (error) {
      return fail(error instanceof Error ? error.message : '原型设计师没有开始')
    }
  })
  ipcMain.handle('jz:build:repairProto', async () => {
    try {
      return ok(await repairProtoPages())
    } catch (error) {
      return fail(error instanceof Error ? error.message : '原型补跑失败')
    }
  })
  ipcMain.handle('jz:model:list', () => ok(listModelSlots()))
  ipcMain.handle('jz:model:save', (_e, payload: { id?: ModelSlotId; provider?: string; model?: string; apiKey?: string }) => {
    const id = payload?.id
    if (id !== 'need' && id !== 'design' && id !== 'code' && id !== 'image') return fail('没有这个位置')
    try {
      return ok(saveModelSlot({ id, provider: String(payload?.provider || ''), model: String(payload?.model || ''), apiKey: payload?.apiKey }))
    } catch (error) {
      return fail(error instanceof Error ? error.message : '保存失败')
    }
  })
  ipcMain.handle('jz:model:ping', async (_e, payload: { id?: ModelSlotId }) => {
    const id = payload?.id
    if (id !== 'need' && id !== 'design' && id !== 'code') return fail('这个位置不能这样测')
    try {
      return ok(await pingModelSlot(id))
    } catch (error) {
      return fail(error instanceof Error ? error.message : '接口没通')
    }
  })

  ipcMain.handle('app:getInfo', () => ok({ name: PRODUCT_NAME, stub: true }))

  ipcMain.handle('jz:tour:get', () => ok(TourService.get()))
  ipcMain.handle('jz:tour:complete', () => ok(TourService.complete()))
  ipcMain.handle('jz:tour:reset', () => ok(TourService.reset()))

  registerWorkspaceIpc()
  registerLocalEnvIpc()
  registerServerIpc()
  registerPreviewIpc()
}
