import type { LocalSiteStatus } from '../../electron/preload/api'

export async function localSiteStatus(): Promise<LocalSiteStatus> {
  const res = await window.electronAPI.build.localSiteStatus()
  if (!res.ok) throw new Error(res.message)
  return res.data
}
