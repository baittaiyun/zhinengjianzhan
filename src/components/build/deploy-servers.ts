import type { BtServer } from '../../../electron/preload/api'

export type DeployServer = BtServer

export function filterDeployServers(query: string, list: DeployServer[]): DeployServer[] {
  const q = query.trim().toLowerCase()
  if (!q) return list
  return list.filter(
    (s) =>
      s.name.toLowerCase().includes(q) ||
      s.host.toLowerCase().includes(q) ||
      s.detail.toLowerCase().includes(q)
  )
}
