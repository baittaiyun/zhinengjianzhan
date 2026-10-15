import type { BuildPhase, DevMode } from '../../electron/preload/api'

export async function getPhase(): Promise<BuildPhase> {
  const res = await window.electronAPI.build.getPhase()
  return res.data
}

export async function setPhase(phase: BuildPhase): Promise<BuildPhase> {
  const res = await window.electronAPI.build.setPhase(phase)
  return res.data
}

export async function getDevMode(): Promise<DevMode> {
  const res = await window.electronAPI.build.getDevMode()
  return res.data
}

export async function setDevMode(mode: DevMode): Promise<DevMode> {
  const res = await window.electronAPI.build.setDevMode(mode)
  return res.data
}
