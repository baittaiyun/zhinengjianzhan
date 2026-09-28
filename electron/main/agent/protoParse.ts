import type { PrototypePageRecord } from './buildSession'
import { closePage, extractHtmlField } from './protoHtmlExtract'

export type ProtoDesignBatch = { pages: PrototypePageRecord[]; images: { id: string; prompt: string }[] }

function parseImagesFromText(cleaned: string): { id: string; prompt: string }[] {
  const images: { id: string; prompt: string }[] = []
  const imageText = /"images"\s*:\s*(\[[\s\S]*?\])/.exec(cleaned)?.[1] || cleaned
  const pair = /"id"\s*:\s*"([^"]+)"\s*,\s*"prompt"\s*:\s*"((?:\\.|[^"\\])*)"/g
  let found: RegExpExecArray | null
  while ((found = pair.exec(imageText))) {
    images.push({
      id: found[1],
      prompt: found[2].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\')
    })
  }
  return images
}

export function parseDesignBatch(text: string): ProtoDesignBatch {
  const fenced = text.match(/```html\s*([\s\S]*?)```/i)?.[1]?.trim() || ''
  const cleaned = text.replace(/```html[\s\S]*?```/gi, '').replace(/```json|```/g, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  let pages: PrototypePageRecord[] = []
  let images: { id: string; prompt: string }[] = []
  let named = ''

  if (start >= 0 && end > start) {
    try {
      const data = JSON.parse(cleaned.slice(start, end + 1)) as {
        pages?: { name?: string; html?: string }[]
        html?: string
        images?: { id?: string; prompt?: string }[]
      }
      if (Array.isArray(data.pages)) {
        for (const row of data.pages) {
          const name = String(row?.name || '').trim()
          const html = typeof row?.html === 'string' ? row.html : ''
          if (!name) continue
          if (!named) named = name
          if (html.includes('<')) pages.push({ name, html })
        }
      } else if (typeof data.html === 'string' && data.html.includes('<')) {
        pages.push({ name: '首页', html: data.html })
      }
      if (Array.isArray(data.images)) {
        images = data.images
          .filter((item) => item?.id && item.prompt)
          .map((item) => ({ id: String(item.id), prompt: String(item.prompt) }))
      }
    } catch {
      /* truncated JSON */
    }
  }

  if (!pages.length) {
    const nameRe = /"name"\s*:\s*"([^"]+)"\s*,\s*"html"\s*:/g
    let match: RegExpExecArray | null
    while ((match = nameRe.exec(cleaned))) {
      const html = extractHtmlField(cleaned, match.index)
      if (html.includes('<')) pages.push({ name: match[1], html: closePage(html) })
    }
  }
  if (!pages.length) {
    const html = extractHtmlField(cleaned)
    if (html.includes('<')) pages.push({ name: '首页', html: closePage(html) })
    else {
      const doc = cleaned.match(/<!DOCTYPE[\s\S]*<\/html>/i)
      if (doc?.[0]) pages.push({ name: '首页', html: doc[0] })
    }
  }
  if (fenced.includes('<')) {
    const name = pages[0]?.name || named || '首页'
    const current = pages[0]?.html || ''
    if (!current.includes('</html>') || fenced.length > current.length) {
      pages = [{ name, html: fenced }]
    }
  }
  images = images.length ? images : parseImagesFromText(cleaned)
  return { pages, images }
}
