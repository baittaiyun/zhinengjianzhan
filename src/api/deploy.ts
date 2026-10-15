import type { DeployCheck, DeployLast, DeployResult, DeployStep } from '../../electron/preload/api'

export async function checkDeploy(serverId: string): Promise<DeployCheck> {
  const res = await window.electronAPI.deploy.check({ serverId })
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function runDeploy(serverId: string, domain: string): Promise<DeployResult> {
  const res = await window.electronAPI.deploy.run({ serverId, domain })
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function listDeploys(): Promise<DeployLast[]> {
  const res = await window.electronAPI.deploy.last()
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export function onDeployProgress(handler: (steps: DeployStep[]) => void): () => void {
  return window.electronAPI.deploy.onProgress(handler)
}
