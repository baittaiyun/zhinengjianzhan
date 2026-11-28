import { ipcMain, shell } from 'electron'
import { AuthService } from '../auth/AuthService'
import { SiteService } from '../sites/SiteService'
import { BuildFlowService, type BuildPhase } from '../build/BuildFlowService'
import { getMainWindow } from '../win'
import { winTrace } from '../winTrace'
import { PRODUCT_NAME } from '../product'
import { VersionService, type CompareKind } from '../workspace/VersionService'
import { registerWorkspaceIpc } from './workspace'
import { registerLocalEnvIpc } from './localenv'
import { registerServerIpc } from './server'
import { registerDeployIpc } from './deploy'
import { registerPreviewIpc } from './preview'
import { registerUpgradeIpc } from './upgrade'
import { TourService } from '../tour/TourService'
import { sendBuildChat, startDevKickoff, pingModelSlot } from '../agent/needChatService'
import { startProtoChat, repairProtoPages, refreshSavedFloats } from '../build/ProtoDesignService'
import { resumeCozePreviewFrame } from '../build/cozeProto'
import { previewDocument } from '../build/protoTemplate'
import { publishPreviewPage } from '../build/protoPreviewHost'
import { downloadLocalSource, installLocalSite, localSiteStatus, setupLocalSite } from '../build/LocalSiteService'
import {
  appendNeedChange,
  messagesForUi,
  appendMessages,
  readPanel,
  readPrototypeHtml,
  saveWechatQr,
  wechatQrSrc,
  saveLogo,
  logoSrc,
  readPrototypePages,
  editSelectedSwatch,
  updatePaletteSwatch,
  upsertPrototypePage,
  writePanel,
  type BuildChatPhase,
  type NeedPanelState
} from '../agent/buildSession'
import { clearSupply, currentSupply, listModelSlots, rechargeSupply, refreshSupply, saveModelSlot, type ModelSlotId } from '../model/ModelConfigService'
import { dashboardSnapshot } from '../dashboard/DashboardService'

function ok<T>(data: T): { ok: true; data: T } {
  return { ok: true, data }
}

function fail(message: string, code = 'error'): { ok: false; code: string; message: string } {
  return { ok: false, code, message }
}

/** 对话或面板传来的 png/jpg data URL，解成字节；不合规返回错误文案 */
function imageBytes(data: unknown, what: string): Buffer | string {
  const m = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/.exec(String(data || ''))
  if (!m) return '只收 png 或 jpg 图片'
  const bytes = Buffer.from(m[2], 'base64')
  if (bytes.length > 2 * 1024 * 1024) return `${what}图片超过 2MB，请压缩后再传`
  const png = bytes[0] === 0x89 && bytes[1] === 0x50
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8
  return png || jpg ? bytes : '只收 png 或 jpg 图片'
}

export function registerIpc(): void {
  void refreshSupply().catch(() => undefined)
  ipcMain.handle('window:minimize', () => {
    const win = getMainWindow()
    winTrace(`main minimize win=${win ? 'ok' : 'null'}`)
    win?.minimize()
    return ok(true)
  })
  ipcMain.handle('window:toggleMaximize', () => {
    const win = getMainWindow()
    if (!win) {
      winTrace('main toggleMaximize win=null')
      return ok(false)
    }
    const wasMaximized = win.isMaximized()
    if (wasMaximized) win.unmaximize()
    else win.maximize()
    winTrace(`main toggleMaximize before=${wasMaximized} after=${win.isMaximized()}`)
    return ok(true)
  })
  ipcMain.handle('window:close', () => {
    const win = getMainWindow()
    winTrace(`main close win=${win ? 'ok' : 'null'}`)
    win?.close()
    return ok(true)
  })
  ipcMain.on('window:trace', (_event, line: unknown) => {
    if (typeof line === 'string') winTrace(`ui ${line.slice(0, 600)}`)
  })

  ipcMain.handle('shell:openExternal', (_e, payload: { url?: string }) => {
    const url = String(payload?.url || '')
    if (!/^https?:\/\//i.test(url)) return ok(false)
    return shell.openExternal(url).then(() => ok(true))
  })

  ipcMain.handle('jz:auth:login', async (_e, payload: { phone?: string; password?: string }) => {
    try {
      const user = await AuthService.login(String(payload?.phone || ''), String(payload?.password || ''))
      await refreshSupply().catch(() => undefined)
      return ok(user)
    } catch (err) {
      return fail(err instanceof Error ? err.message : '登录失败')
    }
  })
  ipcMain.handle('jz:plan:list', async () => {
    try {
      return ok(await AuthService.plans())
    } catch (err) {
      return fail(err instanceof Error ? err.message : '套餐读取失败')
    }
  })
  ipcMain.handle('jz:plan:buy', async (_e, payload: { planId?: number }) => {
    try {
      return ok(await AuthService.buy(Number(payload?.planId || 0)))
    } catch (err) {
      return fail(err instanceof Error ? err.message : '下单失败')
    }
  })
  ipcMain.handle('jz:auth:logout', () => {
    AuthService.logout()
    clearSupply()
    return ok(true)
  })
  ipcMain.handle('jz:auth:session', () => ok(AuthService.session()))
  ipcMain.handle('jz:auth:refresh', async () => {
    try {
      return ok(await AuthService.refreshPlan())
    } catch {
      return ok(AuthService.session())
    }
  })
  ipcMain.handle('jz:dashboard:get', () => ok(dashboardSnapshot()))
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
  ipcMain.handle('jz:sites:open', async (_e, payload: { id?: string }) => {
    const id = String(payload?.id || '')
    if (!id) return fail('没有这个站点')
    const site = await SiteService.open(id)
    return site ? ok(site) : fail('没有这个站点')
  })
  ipcMain.handle('jz:sites:openCurrent', async () => ok(await SiteService.openCurrent()))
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
  ipcMain.handle('jz:build:startDev', async () => {
    try {
      return ok(await startDevKickoff())
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error))
    }
  })
  ipcMain.handle('jz:build:getDevMode', () => ok(BuildFlowService.getDevMode()))
  ipcMain.handle('jz:build:setDevMode', (_e, payload: { mode?: string }) => {
    const mode = payload?.mode === 'talk' || payload?.mode === 'bug' ? payload.mode : 'build'
    return ok(BuildFlowService.setDevMode(mode))
  })
  ipcMain.handle('jz:build:messages', (_e, payload: { phase?: BuildChatPhase }) => {
    const phase = payload?.phase === 'proto' || payload?.phase === 'dev' ? payload.phase : 'need'
    return ok(messagesForUi(phase))
  })
  ipcMain.handle('jz:build:panel', () => ok(readPanel()))
  ipcMain.handle('jz:build:localSiteStatus', async () => {
    try {
      return ok(await localSiteStatus())
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error))
    }
  })
  ipcMain.handle('jz:build:setupLocalSite', async () => {
    try {
      return ok(await setupLocalSite())
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error))
    }
  })
  ipcMain.handle('jz:build:downloadSource', async () => {
    try {
      return ok(await downloadLocalSource())
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error))
    }
  })
  ipcMain.handle('jz:build:installSite', async () => {
    try {
      return ok(await installLocalSite())
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error))
    }
  })
  ipcMain.handle('jz:build:savePanel', (_e, payload: { panel?: NeedPanelState }) => {
    if (!payload?.panel) return ok(readPanel())
    const before = readPanel()
    const saved = writePanel(payload.panel)
    console.log('[panel] save', Object.keys(payload.panel).join(','), 'scaffold=', JSON.stringify(saved.scaffold))
    if (before.wechat !== saved.wechat || before.wechatMode !== saved.wechatMode || before.wechatQr !== saved.wechatQr) {
      try {
        refreshSavedFloats()
      } catch (error) {
        console.warn('[proto] 微信客服更新失败', error instanceof Error ? error.message : error)
      }
    }
    return ok(saved)
  })
  ipcMain.handle('jz:build:wechatQr', () => ok(wechatQrSrc(readPanel())))
  ipcMain.handle('jz:build:saveWechatQr', (_e, payload: { data?: string; chat?: boolean }) => {
    const m = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/.exec(String(payload?.data || ''))
    if (!m) return fail('只收 png 或 jpg 图片')
    const bytes = Buffer.from(m[2], 'base64')
    if (bytes.length > 2 * 1024 * 1024) return fail('二维码图片超过 2MB，请压缩后再传')
    const png = bytes[0] === 0x89 && bytes[1] === 0x50
    const jpg = bytes[0] === 0xff && bytes[1] === 0xd8
    if (!png && !jpg) return fail('只收 png 或 jpg 图片')
    try {
      const panel = saveWechatQr(bytes)
      try {
        refreshSavedFloats()
      } catch (error) {
        console.warn('[proto] 微信客服更新失败', error instanceof Error ? error.message : error)
      }
      if (!payload?.chat) return ok({ panel, src: wechatQrSrc(panel) })
      appendMessages('need', [
        { role: 'user', text: '这是微信二维码', images: [{ title: '微信二维码', file: panel.wechatQr }] },
        { role: 'ai', text: '已存为微信二维码。右侧「补充信息 → 微信客服」已切到「上传二维码」，原型和开发都会用这张。' }
      ])
      return ok({ panel, src: wechatQrSrc(panel), messages: messagesForUi('need') })
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error))
    }
  })
  ipcMain.handle('jz:build:logo', () => ok(logoSrc(readPanel())))
  ipcMain.handle('jz:build:saveLogo', (_e, payload: { data?: string; chat?: boolean }) => {
    const bytes = imageBytes(payload?.data, 'Logo ')
    if (typeof bytes === 'string') return fail(bytes)
    try {
      const panel = saveLogo(bytes)
      if (!payload?.chat) return ok({ panel, src: logoSrc(panel) })
      appendMessages('need', [
        { role: 'user', text: '这是 Logo', images: [{ title: 'Logo', file: panel.logo }] },
        { role: 'ai', text: 'Logo 存好了，右侧「补充信息 → Logo」能看到，页头品牌位会用它。' }
      ])
      return ok({ panel, src: logoSrc(panel), messages: messagesForUi('need') })
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error))
    }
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
    if (AuthService.trialEnded()) return fail('体验时间已结束，请升级套餐')
    const phase = payload?.phase === 'proto' || payload?.phase === 'dev' ? payload.phase : 'need'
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
  ipcMain.handle('jz:build:prototypeHtml', async () => {
    try {
      refreshSavedFloats()
    } catch (error) {
      console.warn('[proto] 补右下角按钮失败', error instanceof Error ? error.message : error)
    }
    try {
      await resumeCozePreviewFrame()
    } catch (error) {
      console.warn('[proto] 本机预览没有接上', error instanceof Error ? error.message : error)
    }
    return ok(readPrototypeHtml())
  })
  ipcMain.handle('jz:build:prototypePages', () => ok(readPrototypePages()))
  ipcMain.handle('jz:build:previewDocument', async (_e, html: unknown) => {
    return ok(await previewDocument(typeof html === 'string' ? html : ''))
  })
  ipcMain.handle('jz:build:publishPreview', async (_e, html: unknown) => {
    return ok(await publishPreviewPage(typeof html === 'string' ? html : ''))
  })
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
    if (AuthService.trialEnded()) return fail('体验时间已结束，请升级套餐')
    try {
      return ok(await startProtoChat())
    } catch (error) {
      return fail(error instanceof Error ? error.message : '原型设计师没有开始')
    }
  })
  ipcMain.handle('jz:build:repairProto', async () => {
    if (AuthService.trialEnded()) return fail('体验时间已结束，请升级套餐')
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
  ipcMain.handle('jz:model:supply', async () => {
    try {
      return ok(await refreshSupply())
    } catch (error) {
      return fail(error instanceof Error ? error.message : '读不到服务商的模型设置', currentSupply().mode)
    }
  })
  ipcMain.handle('jz:model:recharge', async (_e, payload: { packId?: number }) => {
    try {
      return ok(await rechargeSupply(Number(payload?.packId || 0)))
    } catch (error) {
      return fail(error instanceof Error ? error.message : '充值下单失败')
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

  ipcMain.handle('jz:tour:get', (_e, phone?: string) => ok(TourService.get(String(phone || ''))))
  ipcMain.handle('jz:tour:complete', (_e, phone?: string) => ok(TourService.complete(String(phone || ''))))
  ipcMain.handle('jz:tour:reset', () => ok(TourService.reset()))

  registerWorkspaceIpc()
  registerLocalEnvIpc()
  registerServerIpc()
  registerDeployIpc()
  registerPreviewIpc()
  registerUpgradeIpc()
}
