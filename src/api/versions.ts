import type { CompareKind, StubDiff, StubRollback, StubVersion } from '../../electron/preload/api'

export async function listVersions(siteId: string): Promise<StubVersion[]> {
  const res = await window.electronAPI.versions.list(siteId)
  return res.data
}

export async function diffVersions(
  siteId: string,
  versionId: string,
  compare: CompareKind
): Promise<StubDiff> {
  const res = await window.electronAPI.versions.diff(siteId, versionId, compare)
  return res.data
}

export async function rollbackVersion(siteId: string, versionId: string): Promise<StubRollback> {
  const res = await window.electronAPI.versions.rollback(siteId, versionId)
  return res.data
}
