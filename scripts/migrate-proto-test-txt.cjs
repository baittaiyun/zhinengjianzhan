/** 一次性：把旧版 -raw.txt + -report.json 合并为 .json 并导出 -pages/ */
const fs = require('fs')
const path = require('path')

const dir = path.join(__dirname, '..', '..', 'docs', 'jianzhan-zhiniao', 'test-runs')
const stems = [...new Set(
  fs.readdirSync(dir).filter((f) => f.endsWith('-raw.txt')).map((f) => f.replace(/-raw\.txt$/, ''))
)]

function extractHtmlField(text, fromIndex = 0) {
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
      else if (n === '"') out += '"'
      else if (n === '\\') out += '\\'
      else out += n || ''
      i += 2
      continue
    }
    if (c === '"') break
    out += c
    i += 1
  }
  return out
}

const pageFile = { 首页: 'index.html', 产品: 'products.html', 解决方案: 'solutions.html', 服务支持: 'support.html', 客户案例: 'cases.html', 关于我们: 'about.html' }

for (const stem of stems) {
  const rawPath = path.join(dir, `${stem}-raw.txt`)
  const reportPath = path.join(dir, `${stem}-report.json`)
  const outJson = path.join(dir, `${stem}.json`)
  if (fs.existsSync(outJson)) continue
  const content = fs.readFileSync(rawPath, 'utf8')
  const report = fs.existsSync(reportPath) ? JSON.parse(fs.readFileSync(reportPath, 'utf8')) : {}
  const cleaned = content.replace(/```json|```/g, '').trim()
  const pages = []
  const nameRe = /"name"\s*:\s*"([^"]+)"\s*,\s*"html"\s*:/g
  let m
  while ((m = nameRe.exec(cleaned))) {
    const html = extractHtmlField(cleaned, m.index)
    if (html.includes('<')) pages.push({ name: m[1], html })
  }
  const previewDir = path.join(dir, `${stem}-pages`)
  fs.mkdirSync(previewDir, { recursive: true })
  const previewFiles = []
  for (const p of pages) {
    const file = pageFile[p.name] || `${p.name}.html`
    fs.writeFileSync(path.join(previewDir, file), p.html, 'utf8')
    previewFiles.push({ name: p.name, file })
  }
  const artifact = {
    ...report,
    kind: 'proto-rule-test',
    truncated: true,
    modelPageNames: pages.map((p) => p.name),
    previewDir: `docs/jianzhan-zhiniao/test-runs/${stem}-pages`,
    previewFiles,
    modelResponse: content
  }
  fs.writeFileSync(outJson, JSON.stringify(artifact, null, 2), 'utf8')
  console.log('OK', stem, pages.length, 'pages')
}
