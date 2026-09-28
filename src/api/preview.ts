import type {
  CloudflarePreviewConfig,
  CloudflarePreviewPublishResult
} from '../../electron/preload/api'

export async function getPreviewConfig(): Promise<CloudflarePreviewConfig> {
  const res = await window.electronAPI.preview.config()
  return res.data
}

export async function savePreviewConfig(payload: {
  accountId: string
  projectName: string
  apiToken?: string
}): Promise<CloudflarePreviewConfig> {
  const res = await window.electronAPI.preview.saveConfig(payload)
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function testPreviewConnection(): Promise<string> {
  const res = await window.electronAPI.preview.test()
  if (!res.ok) throw new Error(res.message)
  return res.data.message
}

export async function publishPreview(html: string): Promise<CloudflarePreviewPublishResult> {
  const res = await window.electronAPI.preview.publish({ html })
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function deletePreviewProject(): Promise<{ deleted: boolean }> {
  const res = await window.electronAPI.preview.deleteProject()
  if (!res.ok) throw new Error(res.message)
  return res.data
}

export async function clearPreviewConfig(): Promise<CloudflarePreviewConfig> {
  const res = await window.electronAPI.preview.clearConfig()
  if (!res.ok) throw new Error(res.message)
  return res.data
}
