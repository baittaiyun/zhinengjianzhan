import type {
  LocalEnvDetectResult,
  LocalEnvDrive,
  LocalEnvDriveInfo,
  LocalEnvInstallProgress,
  LocalEnvUiId
} from '../../electron/preload/api'

function api() {
  return window.electronAPI.localenv
}

export async function detect(force = false): Promise<LocalEnvDetectResult> {
  const res = await api().detect({ force })
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function select(id: LocalEnvUiId): Promise<LocalEnvDetectResult> {
  const res = await api().select({ id })
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function openInstall(id: LocalEnvUiId): Promise<void> {
  const res = await api().openInstall({ id })
  if (!res.ok) throw new Error(res.message)
}

export async function listDrives(): Promise<LocalEnvDriveInfo[]> {
  const res = await api().listDrives()
  if (!res.ok) throw new Error(res.message)
  return res.data.drives
}

export async function install(id: LocalEnvUiId, drive: LocalEnvDrive): Promise<{ installDir: string; setup: string }> {
  const res = await api().install({ id, drive })
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function openPath(id: LocalEnvUiId): Promise<void> {
  const res = await api().openPath({ id })
  if (!res.ok) throw new Error(res.message)
}

export async function openPanel(id: LocalEnvUiId): Promise<void> {
  const res = await api().openPanel({ id })
  if (!res.ok) throw new Error(res.message)
}

export function onInstallProgress(handler: (progress: LocalEnvInstallProgress) => void): () => void {
  return api().onInstallProgress(handler)
}
