/** 与 v1 environment.json / detect 一致的内核 id */
export type CoreEnvId = 'bt' | 'xp'

export type EnvItem = {
  id: CoreEnvId
  name: string
  installed: boolean
  running: boolean
  selected: boolean
  installPath: string | null
  panelUrl: string | null
  launchPath: string | null
  installUrl: string
  hint: string
}

export type EnvDetectResult = {
  items: EnvItem[]
  selectedId: CoreEnvId | null
}

export type EnvInstallPhase = 'download' | 'extract' | 'launch' | 'done'

export type EnvInstallProgress = {
  id: CoreEnvId
  phase: EnvInstallPhase
  percent: number
  message: string
}

export type EnvDrive = 'C' | 'D' | 'E'

/** 安装/探测只看这几个盘，不全盘扫 */
export const ENV_DRIVES: EnvDrive[] = ['C', 'D', 'E']

export type EnvDriveInfo = {
  letter: EnvDrive
  root: string
  ready: boolean
  recommended: boolean
  freeBytes: number
  freeLabel: string
}
