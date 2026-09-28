/** 从模型 JSON 字符串里抠出 "html" 字段（含转义） */
export function extractHtmlField(text: string, fromIndex = 0): string {
  const slice = fromIndex > 0 ? text.slice(fromIndex) : text
  const key = slice.search(/"html"\s*:/)
  if (key < 0) return ''
  let i = slice.indexOf('"', key + 6)
  if (i < 0) return ''
  i += 1
  let out = ''
  while (i < slice.length) {
    const c = slice[i]
    if (c === '\\') {
      const n = slice[i + 1]
      if (n === 'n') out += '\n'
      else if (n === 't') out += '\t'
      else if (n === 'r') out += '\r'
      else if (n === '"') out += '"'
      else if (n === '\\') out += '\\'
      else if (n === 'u') {
        out += String.fromCharCode(parseInt(slice.slice(i + 2, i + 6), 16) || 0)
        i += 6
        continue
      } else out += n || ''
      i += 2
      continue
    }
    if (c === '"') break
    out += c
    i += 1
  }
  return out
}

export function closePage(html: string): string {
  if (html.includes('<body') && !html.toLowerCase().includes('</html>')) return `${html}</body></html>`
  return html
}
