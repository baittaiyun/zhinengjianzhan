/**
 * 用当前站点 session 的 panel 调设计师模型，规则探测（不写回 session.json）。
 * 运行：在 jianzhan-zhiniao-2 目录执行  npx electron scripts/proto-rule-test.cjs
 */
const { app, safeStorage } = require('electron')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const SITE_ID = 's-mue3s1ep5gj3'
const ROOT = path.join(__dirname, '..')
app.setName('jianzhan-zhiniao-2')
if (process.env.APPDATA) {
  app.setPath('userData', path.join(process.env.APPDATA, 'jianzhan-zhiniao-2'))
}
const OUT_DIR = path.join(ROOT, '..', 'docs', 'jianzhan-zhiniao', 'test-runs')

const CHAT_PROVIDERS = [
  { id: 'deepseek', chatUrl: 'https://api.deepseek.com/chat/completions' },
  { id: 'qwen', chatUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions' },
  { id: 'doubao', chatUrl: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions' },
  { id: 'zhipu', chatUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions' },
  { id: 'kimi', chatUrl: 'https://api.moonshot.cn/v1/chat/completions' },
  { id: 'minimax', chatUrl: 'https://api.minimaxi.com/v1/chat/completions' }
]

function readSkill(rel) {
  return fs.readFileSync(path.join(ROOT, 'resources', 'agents', rel), 'utf8')
}

function loadPanel() {
  const sessionPath = path.join(app.getPath('userData'), 'sites', SITE_ID, 'session.json')
  const raw = JSON.parse(fs.readFileSync(sessionPath, 'utf8'))
  return raw.panel
}

function designCredential() {
  const cfgPath = path.join(app.getPath('userData'), 'model-config.json')
  const file = JSON.parse(fs.readFileSync(cfgPath, 'utf8'))
  const row = file.design
  const provider = CHAT_PROVIDERS.find((p) => p.id === row.provider)
  if (!provider) throw new Error('design 槽位提供商无效')
  const apiKey = safeStorage.decryptString(Buffer.from(row.keyEnc, 'base64'))
  if (!apiKey) throw new Error('design 槽位未配置 API Key')
  return { url: provider.chatUrl, model: row.model, apiKey }
}

function chatBody(model, messages) {
  return {
    model,
    messages,
    temperature: 0.6
  }
}

function analyze(html, images, panel) {
  const checks = []
  const pages = panel.pages || []
  const pageNames = pages.map((p) => p.name)
  let parsedPages = []
  try {
    const m = html.match(/"pages"\s*:\s*(\[[\s\S]*?\])\s*,\s*"images"/)
    if (m) parsedPages = JSON.parse(m[1]).map((x) => x.name)
  } catch {
    /* ignore */
  }
  const docCount = (html.match(/<!DOCTYPE/gi) || []).length
  const singleHtml = /"html"\s*:/.test(html) && !/"pages"\s*:/.test(html)

  checks.push({
    rule: '多页 pages[]',
    pass: parsedPages.length >= pageNames.length && pageNames.every((n) => parsedPages.includes(n)),
    detail: `需求 ${pageNames.length} 页 [${pageNames.join('、')}]; 模型 pages: ${parsedPages.length ? parsedPages.join('、') : '无/单 html'}`
  })
  checks.push({
    rule: '非单页长 html',
    pass: !singleHtml || parsedPages.length > 1,
    detail: singleHtml ? '仅见单个 html 字段' : '含 pages 或多文档'
  })
  checks.push({
    rule: 'images[] 非空（卡片/背景）',
    pass: images.length >= 3,
    detail: `images 条数: ${images.length}`
  })
  const body = html.toLowerCase()
  checks.push({
    rule: '禁 emoji',
    pass: !/[\u{1F300}-\u{1FAFF}]/u.test(html),
    detail: '扫描响应中的 emoji 区段'
  })
  checks.push({
    rule: '禁卡片顶/侧边条（border-top 4px 等）',
    pass: !/border-top:\s*4px|border-left:\s*4px|border-top:\s*3px\s+solid/i.test(body),
    detail: '启发式匹配顶/左边条'
  })
  checks.push({
    rule: '卡片背景图占位 {{id}}',
    pass: /\{\{[a-z0-9-]+\}\}/i.test(html) || /background-image:\s*url/i.test(body),
    detail: '占位符或 background-image'
  })
  checks.push({
    rule: '响应式 @media',
    pass: /@media\s*\(/.test(body),
    detail: '@media 规则'
  })
  checks.push({
    rule: '含 SVG 图标',
    pass: /<svg[\s>]/i.test(html),
    detail: 'inline svg'
  })
  return checks
}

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

function pageFileName(name) {
  const map = { 首页: 'index.html', 产品: 'products.html', 解决方案: 'solutions.html', 服务支持: 'support.html', 客户案例: 'cases.html', 关于我们: 'about.html' }
  return map[name] || `${name.replace(/[^\w\u4e00-\u9fff-]+/g, '-')}.html`
}

function extractJson(raw) {
  const cleaned = raw.replace(/```json|```/g, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  const truncated = start < 0 || end <= start || !cleaned.trim().endsWith('}')
  const images = []
  const pair = /"id"\s*:\s*"([^"]+)"\s*,\s*"prompt"\s*:\s*"((?:\\.|[^"\\])*)"/g
  let found
  while ((found = pair.exec(cleaned))) {
    images.push({ id: found[1], prompt: found[2].replace(/\\n/g, '\n').replace(/\\"/g, '"') })
  }
  let pages = []
  if (start >= 0 && end > start) {
    try {
      const data = JSON.parse(cleaned.slice(start, end + 1))
      if (Array.isArray(data.pages)) {
        pages = data.pages
          .filter((p) => p?.name && typeof p.html === 'string')
          .map((p) => ({ name: String(p.name), html: p.html }))
      } else if (typeof data.html === 'string') {
        pages = [{ name: '首页', html: data.html }]
      }
      const fromRoot = Array.isArray(data.images)
        ? data.images.filter((i) => i?.id && i.prompt).map((i) => ({ id: String(i.id), prompt: String(i.prompt) }))
        : []
      if (fromRoot.length) images.splice(0, images.length, ...fromRoot)
      return { truncated: false, pages, images, cleaned }
    } catch {
      /* 截断 JSON：从 pages 里逐页抠 html */
    }
  }
  const nameRe = /"name"\s*:\s*"([^"]+)"\s*,\s*"html"\s*:/g
  let m
  while ((m = nameRe.exec(cleaned))) {
    const html = extractHtmlField(cleaned, m.index)
    if (html.includes('<')) pages.push({ name: m[1], html })
  }
  if (!pages.length) {
    const html = extractHtmlField(cleaned)
    if (html.includes('<')) pages.push({ name: '首页', html })
  }
  return { truncated: truncated || pages.length === 0, pages, images, cleaned }
}

function writePagePreviews(dir, pages) {
  if (!pages.length) return []
  fs.mkdirSync(dir, { recursive: true })
  const written = []
  for (const p of pages) {
    const file = pageFileName(p.name)
    fs.writeFileSync(path.join(dir, file), p.html, 'utf8')
    written.push({ name: p.name, file })
  }
  return written
}

app.whenReady().then(async () => {
  try {
    const panel = loadPanel()
    const cred = designCredential()
    const system = [
      readSkill('global/skills/content-policy.md'),
      readSkill('global/skills/proto.md'),
      readSkill('global/skills/page-design.md'),
      '交付后需求经理将按 proto-review.md 对稿。严格按 proto.md「程序读取」输出一个 JSON（含 panel.pages 每一页的 html 与完整 images[]），不要 markdown，不要解释。',
      `需求经理交来的 panel：${JSON.stringify(panel)}`
    ].join('\n\n')

    console.log('[proto-rule-test] 调用设计师模型…', cred.model)
    const res = await fetch(cred.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cred.apiKey}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(180_000),
      body: JSON.stringify(
        chatBody(cred.model, [
          { role: 'system', content: system },
          { role: 'user', content: '按已确认的需求交付全部页面的 JSON。' }
        ])
      )
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(body.error?.message || `HTTP ${res.status}`)
    const content = body.choices?.[0]?.message?.content?.trim() || ''
    const parsed = extractJson(content)
    const checks = analyze(content, parsed.images, panel)

    fs.mkdirSync(OUT_DIR, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const base = path.join(OUT_DIR, `proto-rule-test-${stamp}`)
    const previewDir = `${base}-pages`
    const previewFiles = writePagePreviews(previewDir, parsed.pages)

    const artifact = {
      kind: 'proto-rule-test',
      siteId: SITE_ID,
      brand: panel.brand,
      model: cred.model,
      at: new Date().toISOString(),
      truncated: parsed.truncated,
      expectedPageCount: panel.pages?.length,
      modelPageNames: parsed.pages.map((p) => p.name),
      imageCount: parsed.images.length,
      images: parsed.images,
      checks,
      passAll: checks.every((c) => c.pass),
      previewDir: previewFiles.length ? path.relative(path.join(ROOT, '..'), previewDir).replace(/\\/g, '/') : null,
      previewFiles,
      /** 模型原文（含 markdown 围栏时保留，便于对稿；截断时 JSON.parse 会失败，靠 pages 目录看 HTML） */
      modelResponse: content
    }
    fs.writeFileSync(`${base}.json`, JSON.stringify(artifact, null, 2), 'utf8')

    console.log('\n=== 规则探测 ===')
    for (const c of checks) console.log(`${c.pass ? '✓' : '✗'} ${c.rule} — ${c.detail}`)
    console.log(`\n结果 JSON: ${base}.json`)
    if (previewFiles.length) console.log(`页面预览: ${previewDir}/ （双击 index.html）`)
    console.log(`images 样例:`, parsed.images.slice(0, 5))
  } catch (e) {
    console.error('[proto-rule-test] 失败:', e.message || e)
    process.exitCode = 1
  } finally {
    app.quit()
  }
})
