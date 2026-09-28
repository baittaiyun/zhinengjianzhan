import type { BuildPhase } from '../../electron/preload/api'

export async function getPhase(): Promise<BuildPhase> {
  const res = await window.electronAPI.build.getPhase()
  return res.data
}

export async function setPhase(phase: BuildPhase): Promise<BuildPhase> {
  const res = await window.electronAPI.build.setPhase(phase)
  return res.data
}
