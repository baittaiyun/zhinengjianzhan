import type { BtServer } from '../../electron/preload/api'

export async function listServers(): Promise<BtServer[]> {
  const res = await window.electronAPI.server.list()
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function saveServer(payload: {
  id?: string
  name?: string
  prompt?: string
}): Promise<{ server: BtServer; message: string }> {
  const res = await window.electronAPI.server.save(payload)
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function removeServer(id: string): Promise<BtServer[]> {
  const res = await window.electronAPI.server.remove({ id })
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function localAddress(): Promise<{ publicIp: string; lanIp: string; via: string }> {
  const res = await window.electronAPI.server.localAddress()
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function testServer(id: string): Promise<BtServer> {
  const res = await window.electronAPI.server.test({ id })
  if (!res.ok) throw new Error(res.message)
  return res.data
}
