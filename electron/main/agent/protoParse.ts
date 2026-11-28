import type { PrototypePageRecord } from './buildSession'
import { closePage, extractHtmlField } from './protoHtmlExtract'

/** 设计师交的占位图：cutout 为真表示要透明底镂空图（程序出绿幕底再抠底） */
export type ProtoImagePrompt = { id: string; prompt: string; cutout?: boolean }
export type ProtoDesignBatch = { pages: PrototypePageRecord[]; images: ProtoImagePrompt[] }

function parseImagesFromText(cleaned: string): ProtoImagePrompt[] {
  const images: ProtoImagePrompt[] = []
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

type CodeExtras = { styles: string[]; scripts: string[]; parts: string[] }

const STYLE_RE = /<style\b[^>]*>[\s\S]*?<\/style>/gi
const SCRIPT_RE = /<script\b[^>]*>[\s\S]*?<\/script>/gi

/** 回答里所有代码块：第一个 html 块是正文，其余 html/css/js 块都留下来并进这一页 */
function splitFences(text: string): { fenced: string; extras: CodeExtras; cleaned: string } {
  const extras: CodeExtras = { styles: [], scripts: [], parts: [] }
  let fenced = ''
  const cleaned = text.replace(/```([A-Za-z-]*)[^\S\n]*\n?([\s\S]*?)```/g, (whole, langRaw: string, raw: string) => {
    const lang = langRaw.toLowerCase()
    const code = raw.trim()
    if (lang === 'css') {
      if (code) extras.styles.push(/<style\b/i.test(code) ? code : `<style>\n${code}\n</style>`)
      return ''
    }
    if (lang === 'js' || lang === 'javascript') {
      if (code) extras.scripts.push(/<script\b/i.test(code) ? code : `<script>\n${code}\n</script>`)
      return ''
    }
    if (lang === 'html' || (!lang && code.startsWith('<'))) {
      if (!fenced) fenced = code
      else if (!/<!DOCTYPE|<html[\s>]/i.test(code)) {
        extras.styles.push(...(code.match(STYLE_RE) || []))
        extras.scripts.push(...(code.match(SCRIPT_RE) || []))
        const rest = code.replace(STYLE_RE, '').replace(SCRIPT_RE, '').trim()
        if (rest) extras.parts.push(rest)
      }
      return ''
    }
    return whole
  })
  return { fenced, extras, cleaned: cleaned.replace(/```[A-Za-z-]*|```/g, '').trim() }
}

function withExtras(html: string, extras: CodeExtras): string {
  const styles = extras.styles.filter((tag) => !html.includes(tag))
  const scripts = extras.scripts.filter((tag) => !html.includes(tag))
  const parts = extras.parts.filter((part) => !html.includes(part))
  if (!styles.length && !scripts.length && !parts.length) return html
  if (/<\/head>/i.test(html) && /<\/body>/i.test(html)) {
    return html
      .replace(/<\/head>/i, () => `${styles.join('\n')}</head>`)
      .replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `${[...parts, ...scripts].join('\n')}</body>`)
  }
  return [...styles, html, ...parts, ...scripts].join('\n')
}

export function parseDesignBatch(text: string): ProtoDesignBatch {
  const { fenced, extras, cleaned } = splitFences(text)
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  let pages: PrototypePageRecord[] = []
  let images: ProtoImagePrompt[] = []
  let named = ''

  if (start >= 0 && end > start) {
    try {
      const data = JSON.parse(cleaned.slice(start, end + 1)) as {
        pages?: { name?: string; html?: string; file?: string }[]
        html?: string
        images?: { id?: string; prompt?: string; cutout?: unknown }[]
      }
      if (Array.isArray(data.pages)) {
        for (const row of data.pages) {
          const name = String(row?.name || '').trim()
          const html = typeof row?.html === 'string' ? row.html : ''
          const file = String(row?.file || '').trim()
          if (!name) continue
          if (!named) named = name
          if (html.includes('<')) pages.push({ name, html, ...(file ? { file } : {}) })
        }
      } else if (typeof data.html === 'string' && data.html.includes('<')) {
        pages.push({ name: '首页', html: data.html })
      }
      if (Array.isArray(data.images)) {
        images = data.images
          .filter((item) => item?.id && item.prompt)
          .map((item) => ({ id: String(item.id), prompt: String(item.prompt), ...(item.cutout === true || item.cutout === 'true' ? { cutout: true } : {}) }))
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
    const file = pages[0]?.file
    const current = pages[0]?.html || ''
    if (!current.includes('</html>') || fenced.length > current.length) {
      if (!/<\/html>/i.test(current)) extras.styles.unshift(...(current.match(STYLE_RE) || []))
      pages = [{ name, html: fenced, ...(file ? { file } : {}) }]
    }
  }
  if (pages.length === 1) pages[0] = { ...pages[0], html: withExtras(pages[0].html, extras) }
  images = images.length ? images : parseImagesFromText(cleaned)
  return { pages, images }
}
