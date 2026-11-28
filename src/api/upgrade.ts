import type { UpgradeGate, UpgradeProgress, UpgradeSnapshot } from '@/shared/upgrade'

function api() {
  return window.electronAPI.upgrade
}

export async function upgradeSnapshot(refresh = false): Promise<UpgradeSnapshot> {
  const res = await api().snapshot(refresh)
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function upgradeGate(): Promise<UpgradeGate> {
  const res = await api().gate()
  if (!res.ok) return { force: false, blocked: '' }
  return res.data
}

export async function upgradeInstall(id: number): Promise<void> {
  const res = await api().install(id)
  if (!res.ok) throw new Error(res.message)
}

export function onUpgradeProgress(handler: (progress: UpgradeProgress) => void): () => void {
  return api().onProgress(handler)
}
