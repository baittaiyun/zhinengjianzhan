export type HandedFile = { rel: string; body: string }

const PATH_RE = /(?:application|sql|public|runtime)\/[\w./-]+\.(?:php|html|json|js|sql)/gi

function clean(rel: string): string {
  return rel
    .trim()
    .replace(/^[`'"<]+|[`'">:：]+$/g, '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
}

function isFilePath(rel: string): boolean {
  return /^(?:application|sql|public|runtime)\/[\w./-]+\.(?:php|html|js|sql|json)$/i.test(rel)
}

/** 省略号残稿。不是 PHP 的 ...$args，也不是 JS 的 ...name 展开。 */
function sketch(body: string): boolean {
  return (
    /(^|\n)\s*\.\.\.\s*(\n|$)/.test(body) ||
    /VALUES\s*\.\.\./i.test(body) ||
    /\(\s*\.\.\.\s*\)/.test(body) ||
    /\{\s*\.\.\.\s*\}/.test(body) ||
    /=\s*\.\.\./.test(body) ||
    /foreach\s+\.\.\./.test(body) ||
    /\.\.\.(?!\s*[A-Za-z_$])/.test(body)
  )
}

function balanced(text: string): boolean {
  const stripped = text.replace(/'(?:\\.|[^'\\])*'/g, "''").replace(/"(?:\\.|[^"\\])*"/g, '""')
  let depth = 0
  for (const ch of stripped) {
    if (ch === '{') depth += 1
    else if (ch === '}') depth -= 1
    if (depth < 0) return false
  }
  return depth === 0
}

function codeOnly(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/^\s*#.*$/gm, '')
}

function usable(rel: string, body: string): boolean {
  const text = body.trim()
  if (!text) return false
  const ext = rel.slice(rel.lastIndexOf('.')).toLowerCase()
  if (ext === '.json') {
    try {
      JSON.parse(text)
      return true
    } catch {
      return false
    }
  }
  if (sketch(body)) return false
  const code = codeOnly(text)
  if (ext === '.php') {
    if (!text.includes('<?php')) return false
    const declares = /class\s+\w+|function\s+\w+\s*\(|Route::/.test(code)
    const lang = /return\s*\[/.test(code)
    if (!declares && !lang) return false
    if (declares && /class\s+\w+|function\s+\w+\s*\(/.test(code) && !balanced(code)) return false
    return true
  }
  if (ext === '.html') {
    if (/<\?php|function\s+\w+\s*\(/.test(text)) return false
    return /<[a-z!]/i.test(text)
  }
  if (ext === '.js') {
    if (/<\?php|class\s+\w+\s+extends\s+Backend/.test(text)) return false
    return /define\s*\(/.test(text) && balanced(text)
  }
  if (ext === '.sql') return /\b(INSERT|CREATE|ALTER|UPDATE)\b/i.test(code)
  return true
}

function listed(rel: string, expected: string[]): boolean {
  if (!expected.length) return true
  const key = rel.toLowerCase()
  return expected.some((item) => {
    const norm = item.replace(/\\/g, '/').toLowerCase()
    if (norm === 'sql/*.sql') return key.startsWith('sql/') && key.endsWith('.sql')
    return norm === key
  })
}

function remember(found: Map<string, HandedFile>, rel: string, body: string, expected: string[]): void {
  const path = clean(rel)
  if (!isFilePath(path) || !usable(path, body) || !listed(path, expected)) return
  found.set(path.toLowerCase(), { rel: path, body: `${body.replace(/\s+$/, '')}\n` })
}

/**
 * 收下本次点名要补的文件。
 * <<<FILE 路径，或代码块第一行是路径，或代码块前面的说明里写了要补的路径。
 * 省略号和没有结束的代码块不收。同一路径以后面一份完整的为准。
 */
export function parseHandedFiles(text: string, expected: string[] = []): HandedFile[] {
  const found = new Map<string, HandedFile>()
  let match: RegExpExecArray | null

  const marked = /<<<FILE\s+([^\r\n]+)\r?\n([\s\S]*?)(?=<<<FILE\s|<<<END|$)/g
  while ((match = marked.exec(text))) {
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 7)
    if (!after.startsWith('<<<FILE') && !after.startsWith('<<<END')) continue
    remember(found, match[1], match[2], expected)
  }

  const pathFence = /```[a-zA-Z0-9]*[ \t]+([^\r\n`]+\.(?:php|html|js|sql|json))\r?\n([\s\S]*?)```/g
  while ((match = pathFence.exec(text))) remember(found, match[1], match[2], expected)

  const fence = /```([a-zA-Z0-9]*)[ \t]*\r?\n([\s\S]*?)```/g
  while ((match = fence.exec(text))) {
    const info = match[1].trim()
    if (/\.(?:php|html|js|sql|json)$/i.test(info)) continue
    const before = text.slice(Math.max(0, match.index - 800), match.index)
    const paths = [...before.matchAll(PATH_RE)].map((item) => clean(item[0]))
    const hit = [...paths].reverse().find((rel) => listed(rel, expected))
    if (hit) {
      remember(found, hit, match[2], expected)
      continue
    }
    if (info.toLowerCase() === 'sql' && listed('sql/patch.sql', expected)) remember(found, 'sql/patch.sql', match[2], expected)
  }

  return [...found.values()]
}
