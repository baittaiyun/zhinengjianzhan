import { generateChatImage } from '../model/generateImage'
import { saveChatImage, type ChatImage, type ChatMsg } from './buildSession'
import { imageRequestsFromData } from './needOutcomeParse'

function isFirstScreenAsk(text: string): boolean {
  const compact = text.replace(/\s/g, '')
  return compact.includes('第一套是Hero') && compact.includes('第二套是Banner')
}

function stripDesignerAsides(text: string): string {
  return text
    .replace(/（给设计师看的：[\s\S]*?）\s*/g, '')
    .replace(/给设计师看的[：:][\s\S]*?(?=(?:\n\s*第[一二]套是|\n\s*你看中|$))/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function firstScreenPromptsFromText(text: string): { title: string; prompt: string }[] {
  const hero = text.match(/第一套是 Hero[\s\S]*?（给设计师看的：([\s\S]*?)）/)
  const banner = text.match(/第二套是 Banner[\s\S]*?（给设计师看的：([\s\S]*?)）/)
  const out: { title: string; prompt: string }[] = []
  if (hero?.[1]?.trim()) {
    out.push({ title: '第一套 Hero', prompt: `网页UI设计，官网首页首屏，Hero分栏。${hero[1].trim()}` })
  }
  if (banner?.[1]?.trim()) {
    out.push({ title: '第二套 Banner', prompt: `网页UI设计，官网首页首屏，Banner通栏。${banner[1].trim()}` })
  }
  return out
}

async function attachImageRequests(message: ChatMsg, requests: { title: string; prompt: string }[]): Promise<void> {
  if (!requests.length) return
  const images: ChatImage[] = await Promise.all(
    requests.map(async (item) => {
      const generated = await generateChatImage(item.prompt)
      return { title: item.title, file: saveChatImage(generated.bytes, item.title) }
    })
  )
  message.images = images
}

export async function attachChatImages(message: ChatMsg, data: Record<string, unknown> | null): Promise<void> {
  await attachImageRequests(message, imageRequestsFromData(data))
}

export async function ensureFirstScreenImages(message: ChatMsg, data: Record<string, unknown> | null): Promise<void> {
  if (message.images?.length || !isFirstScreenAsk(message.text || '')) return
  const submitted = imageRequestsFromData(data)
  const requests = submitted.length >= 2 ? submitted : firstScreenPromptsFromText(message.text || '')
  if (requests.length < 2) throw new Error('首屏样图没有出来，请再试一次。')
  await attachImageRequests(message, requests)
}

export function hideFirstScreenDesignerTalk(message: ChatMsg): void {
  if (!isFirstScreenAsk(message.text || '')) return
  message.text = stripDesignerAsides(message.text || '')
}
