import type { CoreEnvId, EnvDetectResult, EnvDrive, EnvItem } from './types'
import { detectEnvironments, envInstallUrl, invalidateEnvDetect, pickEnv } from './detect'
import { downloadAndInstall, listInstallDrives, resolveInstallDir, type InstallProgressFn } from './install'

export type UiEnvId = 'phpstudy' | 'bt-win' | 'flyenv'

export type UiEnvItem = {
  id: UiEnvId
  coreId: CoreEnvId | null
  name: string
  desc: string
  platform: string
  detail: string
  installed: boolean
  running: boolean
  selected: boolean
  status: 'ready' | 'missing' | 'optional'
  statusLabel: string
  installPath: string | null
  panelUrl: string | null
  installUrl: string | null
}

export type UiEnvDetectResult = {
  items: UiEnvItem[]
  selectedId: UiEnvId | null
  scannedAt: string
}

const UI_META: Record<UiEnvId, { name: string; desc: string; platform: string; coreId: CoreEnvId | null }> = {
  phpstudy: {
    name: '小皮面板（phpStudy）',
    desc: 'Windows 集成环境',
    platform: 'Windows',
    coreId: 'xp'
  },
  'bt-win': {
    name: '宝塔 Windows 面板',
    desc: '与线上一键部署协同',
    platform: 'Windows',
    coreId: 'bt'
  },
  flyenv: {
    name: 'FlyEnv',
    desc: '跨平台本地栈',
    platform: 'Win / macOS / Linux',
    coreId: null
  }
}

const FLYENV_URL = 'https://www.flyenv.com/'

export function uiToCore(id: UiEnvId): CoreEnvId | null {
  return UI_META[id]?.coreId ?? null
}

export function coreToUi(id: CoreEnvId): UiEnvId {
  return id === 'bt' ? 'bt-win' : 'phpstudy'
}

function detailOf(item: EnvItem | null, uiId: UiEnvId): string {
  if (!item || !item.installed) {
    if (uiId === 'flyenv') return '未检测到。可统一管理 PHP、Node、Python、数据库与本地站点。'
    return item?.hint || '未安装。装上后可本地预览与开发。'
  }
  const lines = [item.hint]
  if (item.installPath) lines.push(`路径 ${item.installPath}`)
  return lines.join('\n')
}

function statusOf(item: EnvItem | null, uiId: UiEnvId): { status: UiEnvItem['status']; statusLabel: string } {
  if (uiId === 'flyenv') return { status: 'optional', statusLabel: '未检测到' }
  if (!item?.installed) return { status: 'missing', statusLabel: '未安装' }
  if (item.running) return { status: 'ready', statusLabel: '就绪' }
  return { status: 'ready', statusLabel: '已安装' }
}

function toUiItem(uiId: UiEnvId, core: EnvItem | null, selectedUi: UiEnvId | null): UiEnvItem {
  const meta = UI_META[uiId]
  const st = statusOf(core, uiId)
  return {
    id: uiId,
    coreId: meta.coreId,
    name: meta.name,
    desc: meta.desc,
    platform: meta.platform,
    detail: detailOf(core, uiId),
    installed: Boolean(core?.installed),
    running: Boolean(core?.running),
    selected: selectedUi === uiId,
    status: st.status,
    statusLabel: st.statusLabel,
    installPath: core?.installPath ?? null,
    panelUrl: core?.panelUrl ?? null,
    installUrl: core?.installUrl ?? (uiId === 'flyenv' ? FLYENV_URL : null)
  }
}

export async function detectForUi(force = false): Promise<UiEnvDetectResult> {
  const core = await detectEnvironments(force)
  const byCore = new Map(core.items.map((item) => [item.id, item]))
  const selectedUi = core.selectedId ? coreToUi(core.selectedId) : null
  const items: UiEnvItem[] = (['phpstudy', 'bt-win', 'flyenv'] as UiEnvId[]).map((uiId) => {
    const coreId = uiToCore(uiId)
    const row = coreId ? byCore.get(coreId) ?? null : null
    return toUiItem(uiId, row, selectedUi)
  })
  return {
    items,
    selectedId: selectedUi,
    scannedAt: new Date().toLocaleString('zh-CN', { hour12: false })
  }
}

export async function selectEnv(uiId: UiEnvId): Promise<UiEnvDetectResult> {
  const coreId = uiToCore(uiId)
  if (!coreId) throw new Error('FlyEnv 尚未接入检测，请手动安装后重新检测')
  const snapshot = await detectEnvironments(false)
  const item = snapshot.items.find((row) => row.id === coreId)
  if (!item?.installed) throw new Error(`${item?.name || '该环境'}尚未安装`)
  pickEnv(coreId)
  return detectForUi(false)
}

export function getInstallUrl(uiId: UiEnvId): string {
  const coreId = uiToCore(uiId)
  if (!coreId) return FLYENV_URL
  return envInstallUrl(coreId)
}

export async function getCoreItem(uiId: UiEnvId): Promise<EnvItem | null> {
  const coreId = uiToCore(uiId)
  if (!coreId) return null
  const snapshot = await detectEnvironments()
  return snapshot.items.find((row) => row.id === coreId) ?? null
}

export async function installEnv(
  uiId: UiEnvId,
  drive: EnvDrive,
  onProgress: InstallProgressFn
): Promise<{ installDir: string; setup: string }> {
  const coreId = uiToCore(uiId)
  if (!coreId) throw new Error('FlyEnv 请前往官网下载')
  const installDir = resolveInstallDir(coreId, drive)
  return downloadAndInstall(coreId, installDir, onProgress)
}

export { listInstallDrives, invalidateEnvDetect }
export type { EnvDetectResult, EnvDrive, EnvInstallProgress } from './types'
