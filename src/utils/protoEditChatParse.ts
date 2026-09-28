/** 从「发到原型对话」预填文案里解析页名与选中块 id */
export function parseProtoEditChat(text: string): { pageName: string; editId: string } | null {
  const raw = text.trim()
  if (!raw) return null
  const pageMatch = raw.match(/请改原型页面「([^」]+)」/) || raw.match(/页面[「『]([^」』]+)[」』]/)
  const idMatch = raw.match(/#(e\d+)/i) || raw.match(/data-jz-edit-id[=:"'\s]+(e\d+)/i)
  if (!pageMatch?.[1] || !idMatch?.[1]) return null
  return { pageName: pageMatch[1].trim(), editId: idMatch[1] }
}

export function isProtoEditChat(text: string): boolean {
  return parseProtoEditChat(text) !== null
}
