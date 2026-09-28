import type { SiteQuota, StubSite } from '../../electron/preload/api'

export async function listSites(): Promise<StubSite[]> {
  const res = await window.electronAPI.sites.list()
  return res.data
}

export async function getSite(id: string): Promise<StubSite | null> {
  const res = await window.electronAPI.sites.get(id)
  return res.data
}

export async function currentSite(): Promise<StubSite | null> {
  const res = await window.electronAPI.sites.current()
  return res.data
}

export async function createSite(): Promise<StubSite> {
  const res = await window.electronAPI.sites.create()
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function getSiteQuota(): Promise<SiteQuota> {
  const res = await window.electronAPI.sites.quota()
  return res.data
}

export async function openSite(id: string): Promise<StubSite> {
  const res = await window.electronAPI.sites.open(id)
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function openCurrentSite(): Promise<StubSite> {
  const res = await window.electronAPI.sites.openCurrent()
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function touchSite(payload?: { id?: string; name?: string }): Promise<StubSite> {
  const res = await window.electronAPI.sites.touch(payload)
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function removeSite(id: string): Promise<void> {
  const res = await window.electronAPI.sites.remove(id)
  if (!res.ok) throw new Error(res.message)
}
