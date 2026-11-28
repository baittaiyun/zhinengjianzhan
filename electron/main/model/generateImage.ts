import { imageGenNote } from './imageGenLog'
import { noteImage } from '../dashboard/usageLedger'
import { afterPlatformCall, readImageCredential } from './ModelConfigService'
import { CUTOUT_PROMPT, keyOutGreen } from './cutoutImage'

const IMAGE_TIMEOUT_MS = 120_000
const WAIT_NOTE_MS = 15_000

export type GeneratedImage = {
  bytes: Buffer
}

function imageSize(provider: string, model: string): string {
  const mid = model.toLowerCase()
  if (mid.includes('seedream')) return '2560x1440'
  if (provider === 'qwen-image') return '1664*928'
  if (provider === 'siliconflow-image') return mid.includes('qwen-image') ? '1664x928' : '1024x1024'
  return '1920x1080'
}

function waitedSec(started: number): number {
  return Math.round((Date.now() - started) / 1000)
}

function hostPath(src: string): string {
  try {
    const url = new URL(src)
    return `${url.host}${url.pathname}`
  } catch {
    return '地址无法解析'
  }
}

async function downloadImage(src: string, label: string, started: number): Promise<Buffer> {
  imageGenNote(`[生图] ${label} 结果是地址，开始下载 ${hostPath(src)}，已等 ${waitedSec(started)} 秒`)
  const res = await fetch(src)
  if (!res.ok) throw new Error(`下载出图失败（HTTP ${res.status}）`)
  return Buffer.from(await res.arrayBuffer())
}

export type GenerateImageOptions = { /** 镂空：出绿幕底再抠成透明 PNG */ cutout?: boolean }

export async function generateChatImage(prompt: string, label = '一张', opts: GenerateImageOptions = {}): Promise<GeneratedImage> {
  let text = prompt.trim()
  if (!text) throw new Error('出图需要提示词')
  if (opts.cutout) text = `${text}
${CUTOUT_PROMPT}`
  const cred = readImageCredential()
  const size = imageSize(cred.provider, cred.model)
  const body: Record<string, unknown> = {
    model: cred.model,
    prompt: text,
    n: 1,
    size
  }
  if (cred.provider === 'seedream' || cred.provider === 'jimeng') body.watermark = false
  if (cred.provider === 'siliconflow-image') {
    body.image_size = size
    body.batch_size = 1
  }

  const started = Date.now()
  imageGenNote(
    `[生图] ${label} 已发出请求 model=${cred.model} size=${size}，等待接口，最长 ${IMAGE_TIMEOUT_MS / 1000} 秒`
  )
  const timer = setInterval(() => {
    imageGenNote(`[生图] ${label} 仍在等待接口，已 ${waitedSec(started)} 秒`)
  }, WAIT_NOTE_MS)

  let res: Response
  try {
    res = await fetch(cred.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cred.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS)
    })
  } catch (error: unknown) {
    const name = error instanceof Error ? error.name : ''
    const message =
      name === 'TimeoutError' || name === 'AbortError'
        ? '出图超时（约 2 分钟），请稍后再试。'
        : error instanceof Error
          ? error.message
          : String(error)
    imageGenNote(`[生图] ${label} 失败 ${message}，已等 ${waitedSec(started)} 秒`)
    throw new Error(message)
  } finally {
    clearInterval(timer)
  }
  afterPlatformCall(cred.url, res.status)

  imageGenNote(`[生图] ${label} 接口已返回 HTTP ${res.status}，已等 ${waitedSec(started)} 秒，开始读结果`)
  const json = (await res.json().catch(() => ({}))) as {
    data?: Array<{ b64_json?: string; b64Json?: string; url?: string }>
    images?: Array<{ b64_json?: string; b64Json?: string; url?: string }>
    error?: { message?: string }
    message?: string
  }
  if (!res.ok) {
    const message = json.error?.message || json.message || `出图失败（HTTP ${res.status}）`
    imageGenNote(`[生图] ${label} 失败 ${message}，已等 ${waitedSec(started)} 秒`)
    throw new Error(message)
  }
  const row = json.data?.[0] ?? json.images?.[0]
  if (!row) {
    imageGenNote(`[生图] ${label} 失败 出图接口没有返回图片，已等 ${waitedSec(started)} 秒`)
    throw new Error('出图接口没有返回图片')
  }
  const b64 = row.b64_json || row.b64Json || ''
  const bytes = b64 ? Buffer.from(b64, 'base64') : row.url ? await downloadImage(row.url, label, started) : null
  if (!bytes) {
    imageGenNote(`[生图] ${label} 失败 出图结果既没有文件也没有地址，已等 ${waitedSec(started)} 秒`)
    throw new Error('出图结果既没有文件也没有地址')
  }
  noteImage()
  imageGenNote(`[生图] ${label} 成功 ${bytes.length} 字节，用时 ${waitedSec(started)} 秒`)
  if (opts.cutout) {
    try {
      const png = keyOutGreen(bytes)
      imageGenNote(`[生图] ${label} 已抠成透明 PNG ${png.length} 字节`)
      return { bytes: png }
    } catch (error) {
      imageGenNote(`[生图] ${label} 抠底失败，保留原图：${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return { bytes }
}
