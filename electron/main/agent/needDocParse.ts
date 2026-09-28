import mammoth from 'mammoth'
import { extractText, getDocumentProxy } from 'unpdf'

const MAX_BYTES = 12 * 1024 * 1024
const MAX_CHARS = 40_000

export type NeedDocFile = { name: string; data: string }

const ALLOWED = new Set(['md', 'markdown', 'txt', 'docx', 'pdf'])

function extOf(name: string): string {
  const base = name.trim().split(/[/\\]/).pop() || ''
  const dot = base.lastIndexOf('.')
  return dot >= 0 ? base.slice(dot + 1).toLowerCase() : ''
}

function clip(text: string, name: string): string {
  const clean = text.replace(/\u0000/g, '').trim()
  if (!clean) throw new Error(`「${name}」里没有读出文字`)
  if (clean.length <= MAX_CHARS) return clean
  return `${clean.slice(0, MAX_CHARS)}\n\n（后面的内容过长，已截断）`
}

async function textFrom(name: string, buf: Buffer): Promise<string> {
  const ext = extOf(name)
  if (ext === 'md' || ext === 'markdown' || ext === 'txt') return buf.toString('utf8')
  if (ext === 'docx') {
    const result = await mammoth.extractRawText({ buffer: buf })
    return result.value || ''
  }
  if (ext === 'pdf') {
    const pdf = await getDocumentProxy(new Uint8Array(buf))
    const result = await extractText(pdf, { mergePages: true })
    return result.text
  }
  if (ext === 'doc') throw new Error('旧版 Word（.doc）请另存为 .docx 再发')
  throw new Error('只接收 Markdown、Word（.docx）和 PDF')
}

export async function parseNeedDocs(files: NeedDocFile[]): Promise<{ names: string[]; docText: string }> {
  if (!files.length) throw new Error('没有文件')
  const parts: string[] = []
  const names: string[] = []
  for (const file of files) {
    const name = file.name.trim() || '未命名'
    const ext = extOf(name)
    if (!ALLOWED.has(ext)) {
      if (ext === 'doc') throw new Error('旧版 Word（.doc）请另存为 .docx 再发')
      throw new Error('只接收 Markdown、Word（.docx）和 PDF')
    }
    const buf = Buffer.from(file.data, 'base64')
    if (!buf.length) throw new Error(`「${name}」是空文件`)
    if (buf.length > MAX_BYTES) throw new Error(`「${name}」超过 12MB`)
    let raw = ''
    try {
      raw = await textFrom(name, buf)
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (message.startsWith('只接收') || message.startsWith('旧版')) throw error
      throw new Error(`「${name}」打不开，请确认是未加密的 Markdown、Word（.docx）或 PDF`)
    }
    const text = clip(raw, name)
    names.push(name)
    parts.push(`《${name}》\n${text}`)
  }
  return { names, docText: parts.join('\n\n') }
}
