import fs from 'fs'
import http from 'http'
import path from 'path'
import { readAgentSkill } from '../agent/readSkill'
import { readLocalSite, readPanel } from '../agent/buildSession'
import { scaffoldBrief } from '../agent/needChatPrompt'
import { guardSiteWrite } from '../agent/write-guard'
import { askCode, askReply, noteStop } from './devAsk'
import { emitDevWork } from './devWork'
import { parseHandedFiles } from './parseHanded'
import { protoTemplates } from './DevBuildService'
import { localPhpExe } from './LocalSiteService'
import { ensureJzcms, importSiteSchema } from './JzcmsService'

type Result = { files: string[]; summary: string; done: boolean; finished: string[] }
type Page = { name: string; rel: string; stem: string; html: string }

export const MANIFEST_REL = 'runtime/jz/site.json'
const STEP_SCHEMA = '结构清单'
const STEP_TAGS = '模板标签'
const STEP_CHECK = '收尾检查'
const STEPS = [STEP_SCHEMA, STEP_TAGS, STEP_CHECK]
const COMMON = ['application/index/view/jz/common/site_header.html', 'application/index/view/jz/common/site_footer.html']

/** 原型右下角的二维码和微信号由程序换成 {jz:site}，default 留原型里的图和号 */
export function wechatTags(html: string): string {
  return html
    .replace(/<div class="jz-wx-qr" data-site="qrcode">([\s\S]*?)<\/div>/g, (_all, inner: string) => {
      const src = /<img[^>]*src="([^"{}]*)"/i.exec(inner)?.[1] || ''
      const tag = src && !src.startsWith('data:') ? `{jz:site name="qrcode" default="${src}"/}` : '{jz:site name="qrcode"/}'
      return `<div class="jz-wx-qr"><img src="${tag}" alt="微信二维码"></div>`
    })
    .replace(/<span data-site="wechat">([^<]*)<\/span>/g, (_all, id: string) => `<span>{jz:site name="wechat" default="${id.replace(/["{}]/g, '').trim()}"/}</span>`)
}

/** 清单里补「微信号」设置项，后台才有地方填 */
function ensureWechatSetting(root: string, backupDir: string): void {
  const raw = read(root, MANIFEST_REL)
  if (!raw) return
  let manifest: { settings?: { name?: string }[] }
  try {
    manifest = JSON.parse(raw)
  } catch {
    return
  }
  const settings = Array.isArray(manifest.settings) ? manifest.settings : []
  if (settings.some((item) => item?.name === 'wechat')) return
  manifest.settings = [...settings, { name: 'wechat', title: '微信号', type: 'string' } as { name?: string }]
  backupAndWrite(root, MANIFEST_REL, `${JSON.stringify(manifest, null, 2)}
`, backupDir)
}

export function resumeFinished(
  root: string,
  saved: { copied: boolean; finished: string[]; done: boolean }
): { copied: boolean; finished: string[]; done: boolean } {
  const kept = saved.finished.filter((name) => STEPS.includes(name))
  const finished = fs.existsSync(path.join(root, MANIFEST_REL)) ? kept : []
  return { ...saved, finished, done: saved.done && finished.length === STEPS.length }
}

function rules(): string {
  return [
    readAgentSkill('global/skills/content-policy.md'),
    readAgentSkill('fastadmin/develop/jzcms.md'),
    '## TAGS',
    readAgentSkill('fastadmin/develop/jzcms-tags.md'),
    '## SCHEMA',
    readAgentSkill('fastadmin/develop/jzcms-schema.md'),
    scaffoldBrief(readPanel()),
    '文件用 <<<FILE 相对路径 开头，下一行起是全文，<<<END 结束。'
  ]
    .filter(Boolean)
    .join('\n\n')
}

function read(root: string, rel: string): string {
  const file = path.join(root, rel)
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
}

function backupAndWrite(root: string, rel: string, body: string, backupDir: string): void {
  const file = path.join(root, rel)
  if (fs.existsSync(file)) {
    const to = path.join(root, backupDir, rel)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.copyFileSync(file, to)
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, body, 'utf8')
}

function classSet(html: string): Set<string> {
  const out = new Set<string>()
  for (const m of html.matchAll(/\bclass\s*=\s*"([^"]*)"/gi)) {
    for (const name of m[1].replace(/\{[^}]*\}/g, ' ').split(/\s+/)) if (/^[A-Za-z_-][\w-]*$/.test(name)) out.add(name)
  }
  return out
}

function assetSet(html: string): Set<string> {
  const out = new Set<string>()
  for (const m of html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)\s*=\s*"([^"{]+)"/gi)) out.add(m[1])
  return out
}

/** 换标签前后对比：原型的 class、脚本、样式要原样留着，不许出现 PHP */
export function tagProblems(before: string, after: string): string[] {
  const problems: string[] = []
  if (/<\?php|\{php\}|\bDb::|\{:\s*(?!url\b)[a-z_]+\(/i.test(after)) problems.push('模板里不许写 PHP（<?php、{php}、Db::、{:函数()}），只用 {jz:*} 标签')
  const old = classSet(before)
  const now = classSet(after)
  const pagebar = /\{jz:pagebar/.test(after)
  const lost = [...old].filter((name) => !now.has(name) && !(pagebar && /pag/i.test(name)))
  const added = [...now].filter((name) => !old.has(name))
  if (lost.length) problems.push(`原型的 class 被删了：${lost.slice(0, 12).join('、')}`)
  if (added.length) problems.push(`新起了原型没有的 class：${added.slice(0, 12).join('、')}`)
  const assets = [...assetSet(before)].filter((src) => !assetSet(after).has(src))
  if (assets.length) problems.push(`原型引用的样式或脚本被删了：${assets.slice(0, 6).join('、')}`)
  if (!/\{jz:/.test(after) && /[\u4e00-\u9fa5]/.test(before)) problems.push('一个 {jz:*} 标签都没换')
  return problems
}

function get(host: string, url: string, body?: string): Promise<{ status: number; text: string }> {
  return new Promise((resolve) => {
    const req = http.request(
      { host: '127.0.0.1', port: 80, path: url, method: body ? 'POST' : 'GET', timeout: 20000,
        headers: { Host: host, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest' } : {}) } },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString('utf8') }))
      }
    )
    req.on('error', (e) => resolve({ status: 0, text: e.message }))
    req.on('timeout', () => req.destroy(new Error('超时')))
    if (body) req.write(body)
    req.end()
  })
}

type FormField = { name?: string; title?: string; required?: number | boolean }

type Manifest = {
  models?: { name?: string; fields?: { name?: string; type?: string }[] }[]
  channel_fields?: { name?: string }[]
  channels?: { diyname?: string; type?: string; model?: string; list_tpl?: string; show_tpl?: string }[]
  contents?: { channel?: string; title?: string; content?: string; fields?: Record<string, unknown> }[]
  forms?: { diyname?: string; fields?: FormField[] }[]
}

function manifestOf(root: string): Manifest {
  try {
    return JSON.parse(read(root, MANIFEST_REL) || '{}')
  } catch {
    return {}
  }
}

function htmlFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name)
    if (d.isDirectory()) return htmlFiles(p)
    return d.name.endsWith('.html') ? [p] : []
  })
}

const SEO_HEAD = [
  '<title>{jz:seo type="title"/}</title>',
  '<meta name="keywords" content="{jz:seo type="keywords"/}">',
  '<meta name="description" content="{jz:seo type="description"/}">'
]

/** <head> 里的标题、关键词、描述由系统统一换成 {jz:seo}，不交给 AI；可重复执行 */
export function seoHead(html: string): string {
  return html.replace(/(<head\b[^>]*>)([\s\S]*?)(<\/head>)/i, (_m, open: string, inner: string, close: string) => {
    const indent = (inner.match(/\n([ \t]*)</) || [])[1] ?? '    '
    const cleaned = inner
      .replace(/[ \t]*<title\b[^>]*>[\s\S]*?<\/title>[ \t]*\r?\n?/gi, '')
      .replace(/[ \t]*<meta\b[^>]*\bname=["'](?:keywords|description)["'][^>]*>[ \t]*\r?\n?/gi, '')
    const block = SEO_HEAD.map((l) => indent + l).join('\n')
    const anchor = cleaned.match(/<meta\b[^>]*name=["']viewport["'][^>]*>|<meta\b[^>]*charset[^>]*>/i)
    const next = anchor ? cleaned.replace(anchor[0], () => `${anchor[0]}\n${block}`) : `\n${block}${cleaned}`
    return open + next + close
  })
}

const isBlank = (v: unknown) => v == null || (Array.isArray(v) ? !v.length : String(v).trim() === '')

/** 模板里还写死的成段文字（表单、脚本、样式、图标除外），后台改不了 */
function hardText(html: string): string[] {
  const body = html
    .replace(/<head\b[\s\S]*?<\/head>/i, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|svg|form|select|textarea)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/\{[^{}]*\}/g, '')
  const out = new Set<string>()
  for (const x of body.matchAll(/>([^<>]+)</g)) {
    const t = x[1].replace(/\s+/g, ' ').trim()
    if ((t.match(/[\u4e00-\u9fa5]/g) || []).length >= 8) out.add(t)
  }
  return [...out]
}

/** 模板用到的字段清单里要有，内容条目要照原型填上字段值和正文 */
function dataIssues(root: string): string[] {
  const m = manifestOf(root)
  const own = new Set([...(m.models || []).flatMap((mo) => (mo.fields || []).map((f) => f.name)), ...(m.channel_fields || []).map((f) => f.name)])
  const used = new Map<string, string>()
  const bodyTpls = new Set<string>()
  for (const file of htmlFiles(path.join(root, 'application', 'index', 'view', 'jz'))) {
    const rel = path.relative(root, file).replace(/\\/g, '/')
    const html = read(root, rel)
    for (const x of html.matchAll(/\{jz:(?:field|lines|images|related)\s+name="(\w+)"/g)) if (!used.has(x[1])) used.set(x[1], rel)
    if (/\{jz:article\s+field="content"/.test(html)) bodyTpls.add(path.basename(file, '.html'))
  }
  const issues: string[] = []
  const byRel = new Map<string, string[]>()
  for (const [n, rel] of used) if (!own.has(n)) byRel.set(rel, [...(byRel.get(rel) || []), n])
  const missing = [...byRel].map(([rel, ns]) => `${path.basename(rel)} 里的 ${ns.join('、')}`)
  if (missing.length) issues.push(`模板用了字段：${missing.join('；')}。这些字段清单里哪个模型都没有。照模板的字段名给对应模型加上这些字段（类型照原型选，多行列表用 lines），contents 里每条都照原型填上值`)
  for (const ch of m.channels || []) {
    const mine = (m.contents || []).filter((c) => c.channel === ch.diyname)
    if (!mine.length) continue
    const fields = (m.models || []).find((mo) => mo.name === ch.model)?.fields || []
    const empty = fields
      .filter((f) => f.name && used.has(f.name) && mine.every((c) => isBlank(c.fields?.[f.name as string])))
      .map((f) => f.name)
    if (empty.length) issues.push(`栏目 ${ch.diyname} 的 contents 里，模板用到的字段 ${empty.join('、')} 一条都没填，照原型填上`)
    if (ch.show_tpl && bodyTpls.has(ch.show_tpl) && mine.every((c) => isBlank(c.content)))
      issues.push(`栏目 ${ch.diyname} 的详情模板 ${ch.show_tpl} 有正文，contents 里的 content 一条都没填，照原型详情页的正文写（每条一两段）`)
  }
  const cols = new Map<string, { rel: string; n: number }>()
  for (const file of htmlFiles(path.join(root, 'application', 'index', 'view', 'jz'))) {
    const rel = path.basename(file)
    for (const x of read(root, path.relative(root, file)).matchAll(/\{jz:lines[^}]*name="(\w+)"[^}]*\}([\s\S]*?)\{\/jz:lines\}/g)) {
      const n = Math.max(-1, ...[...x[2].matchAll(/\{\$row.(\d+)/g)].map((y) => Number(y[1]))) + 1
      if (n > (cols.get(x[1])?.n || 0)) cols.set(x[1], { rel, n })
    }
  }
  for (const [name, { rel, n }] of cols) {
    if (n < 2) continue
    const short = (m.contents || []).filter((c) => {
      const v = c.fields?.[name]
      return typeof v === 'string' && v.split(/\r?\n/).some((l) => l.trim() && l.split(/[|\uFF5C]/).length < n)
    })
    if (short.length)
      issues.push(`${rel} 的 {jz:lines name="${name}"} 每行要用 | 分成 ${n} 段（对应 {$row.0}…{$row.${n - 1}}），contents 里 ${short.slice(0, 5).map((c) => c.title).join('、')} 的 ${name} 段数不够，照原型补齐每段`)
  }
  return issues
}

const FORM_SKIP = new Set(['jz_hp', 'captcha', '__token__'])

/** 模板里表单的输入框 name 要和清单里这个表单的字段对上：不能有多的，必填的不能少；模板没标必填时，电话和第一个多行文本框默认必填 */
function formFieldIssues(html: string, forms: Map<string, FormField[]>): string {
  const issues: string[] = []
  for (const m of html.matchAll(/<form\b[^>]*\{jz:form\s+name="([\w-]+)"[^}]*\}[^>]*>([\s\S]*?)<\/form>/g)) {
    const fields = forms.get(m[1])
    if (!fields) {
      issues.push(`表单 ${m[1]} 在清单 forms 里没有`)
      continue
    }
    const inputs = [...m[2].matchAll(/<(input|select|textarea)\b([^>]*)>/g)]
      .map((x) => ({
        tag: x[1],
        name: (x[2].match(/\bname="([^"[\]]+)(?:\[\])?"/) || [])[1] || '',
        required: /\srequired(?:[\s=/]|$)/.test(x[2])
      }))
      .filter((x) => x.name && !FORM_SKIP.has(x.name))
    const names = new Set(inputs.map((x) => x.name))
    const marked = inputs.filter((x) => x.required).map((x) => x.name)
    const must = new Set(
      marked.length
        ? marked
        : [
            ...inputs.filter((x) => /phone|mobile|tel/i.test(x.name)).map((x) => x.name),
            ...inputs.filter((x) => x.tag === 'textarea').slice(0, 1).map((x) => x.name)
          ]
    )
    const known = new Map(fields.map((f) => [f.name || '', f]))
    const extra = [...names].filter((n) => !known.has(n))
    const missing = fields.filter((f) => f.required && f.name && !names.has(f.name)).map((f) => f.name)
    const loose = [...must].filter((n) => known.has(n) && !known.get(n)?.required)
    if (!extra.length && !missing.length && !loose.length) continue
    const parts = [
      extra.length ? `模板里的输入框 ${extra.join('、')} 在清单这个表单的 fields 里没有` : '',
      missing.length ? `清单里的必填字段 ${missing.join('、')} 模板里没有输入框` : '',
      loose.length ? `${loose.join('、')} 应该是必填，清单里没写 required: 1` : ''
    ].filter(Boolean)
    issues.push(`表单 ${m[1]}：${parts.join('；')}。模板里这个表单是：\n${m[0].slice(0, 1500)}`)
  }
  return issues.length
    ? `${issues.join('\n')}\n以模板为准改清单的 forms：模板里每个输入框都要有同名字段，title 照模板的文字。必填：模板标了 required 的照模板；模板一个都没标时，电话（name 含 phone、mobile、tel）和第一个多行文本框写 required: 1，其余写 0；模板里没有的字段 required 写 0。模板不改。`
    : ''
}

/** 每个模板对应的前台地址：首页 /，栏目模板 /栏目标识；详情模板没有固定地址，跳过 */
function pageUrls(root: string, pages: Page[]): { rel: string; url: string }[] {
  const channels = manifestOf(root).channels || []
  const out: { rel: string; url: string }[] = []
  for (const page of pages) {
    if (page.stem === 'index') {
      out.push({ rel: page.rel, url: '/' })
      continue
    }
    const ch = channels.find((c) => (c.list_tpl || c.diyname) === page.stem && c.type !== 'link')
    if (ch?.diyname) out.push({ rel: page.rel, url: `/${ch.diyname}` })
  }
  return out
}

function pageError(text: string): string {
  const m = text.match(/模板不存在[^<]*|系统发生错误|页面错误！请稍后再试|<h1>[^<]*Exception[^<]*<\/h1>|\[\s*\d+\s*\][^<]{0,160}/)
  return m ? m[0].replace(/<[^>]+>/g, '').slice(0, 200) : ''
}

/** 改清单时原有的模型、栏目、表单、内容不许丢 */
function manifestLost(before: Manifest, after: Manifest): string[] {
  const keys = (m: Manifest) =>
    new Set([
      ...(m.models || []).map((x) => `模型 ${x.name}`),
      ...(m.channels || []).map((x) => `栏目 ${x.diyname}`),
      ...(m.forms || []).map((x) => `表单 ${x.diyname}`),
      ...(m.contents || []).map((x) => `内容 ${x.title}`)
    ])
  const now = keys(after)
  return [...keys(before)].filter((k) => !now.has(k))
}

async function writeManifest(root: string, php: string, pages: Page[], files: string[], hint = ''): Promise<string> {
  const system = rules()
  const listing = pages
    .map((p) => `### ${p.name}（模板 ${p.rel}，栏目标识 ${p.stem}）\n${read(root, p.rel).slice(0, 14000)}`)
    .join('\n\n')
  let user = [
    `照下面的原型页写结构清单 ${MANIFEST_REL}，只交这一个文件。`,
    '首页不是栏目；其余每页一个栏目，diyname 用上面写的栏目标识；详情页模板写在对应列表栏目的 show_tpl；原型卡片上的条目全部写进 contents。',
    listing
  ].join('\n\n')
  const original = hint ? read(root, MANIFEST_REL) : ''
  if (hint) user = [`收尾检查发现清单要改：\n${hint}`, `在现有清单上改，其余内容不动，交完整的 ${MANIFEST_REL}。现有清单：`, original].join('\n\n')
  let last = ''
  for (let tries = 1; tries <= 4; tries++) {
    emitDevWork({ coding: true, file: MANIFEST_REL, files: [...files], note: `写结构清单（第 ${tries} 次）` })
    const reply = await askReply(system, user, true, 32000)
    const handed = parseHandedFiles(reply.text, [MANIFEST_REL]).find((f) => f.rel === MANIFEST_REL)
    let problem = ''
    if (!handed && reply.cutOff) problem = `输出太长被截断了，${MANIFEST_REL} 没交完整。contents 的正文 body 先写一两句，其余字段照写，<<<END 一定要写上`
    else if (!handed) problem = `没有交 ${MANIFEST_REL}。要用 <<<FILE ${MANIFEST_REL} 开头，下一行起写完整的 JSON，最后一行写 <<<END`
    else {
      try {
        JSON.parse(handed.body)
      } catch (error) {
        problem = `不是合法 JSON：${error instanceof Error ? error.message : String(error)}`
      }
    }
    if (!problem && handed && original) {
      const lost = manifestLost(JSON.parse(original), JSON.parse(handed.body))
      if (lost.length) problem = `清单把原来的东西删了或改了名：${lost.slice(0, 10).join('、')}。只能在现有清单上补字段、补值，原有的模型、栏目、表单、内容一条都不能删、不能改名`
    }
    if (!problem && handed) {
      backupAndWrite(root, MANIFEST_REL, handed.body, `runtime/jz-dev-backup/${Date.now()}`)
      if (!files.includes(MANIFEST_REL)) files.push(MANIFEST_REL)
      const run = await importSiteSchema(root, php, path.join(root, MANIFEST_REL))
      if (run.ok) return ''
      problem = run.out
    }
    last = problem
    user = [`清单没有导入成功，原因如下。只改清单，再交一次完整的 ${MANIFEST_REL}。`, problem, ...(original ? [`要改的问题：\n${hint}`, '原来的清单（以它为准，在它上面改）：', original] : ['你上次交的清单：', handed?.body || '（没有）'])].join('\n\n')
  }
  return `结构清单 4 次都没导入成功：${last.slice(0, 600)}`
}

async function tagOne(root: string, rel: string, original: string, extra: string, files: string[], backupDir: string): Promise<string> {
  const system = rules()
  const manifest = read(root, MANIFEST_REL)
  let user = [
    `把模板 ${rel} 里写死的文字、列表、链接、表单换成 {jz:*} 标签，交回完整的文件（只交这一个）。HTML 结构、class、图片、样式、脚本原样保留。`,
    extra,
    `已导入的结构清单 ${MANIFEST_REL}：\n${manifest}`,
    `现在的模板：\n<<<FILE ${rel}\n${original}\n<<<END`
  ]
    .filter(Boolean)
    .join('\n\n')
  let last = ''
  for (let tries = 1; tries <= 3; tries++) {
    emitDevWork({ coding: true, file: rel, files: [...files], note: `换标签 ${rel}（第 ${tries} 次）` })
    const handed = parseHandedFiles(await askCode(system, user, true, 16000), [rel]).find((f) => f.rel === rel)
    const problems = handed ? tagProblems(original, handed.body) : [`没有交 ${rel}`]
    if (handed && !problems.length) {
      const guard = guardSiteWrite(rel, handed.body, 'front')
      if (!guard.ok) problems.push(guard.message)
    }
    if (handed && !problems.length) {
      backupAndWrite(root, rel, handed.body, backupDir)
      if (!files.includes(rel)) files.push(rel)
      return ''
    }
    last = problems.join('；')
    user = [`${rel} 没有写入：${last}`, '按原因改好，再交一次完整文件。', `原来的模板：\n<<<FILE ${rel}\n${original}\n<<<END`].join('\n\n')
  }
  return `${rel} 换标签 3 次都没通过：${last}`
}

async function check(root: string, php: string, host: string, pages: Page[]): Promise<{ rel: string; reason: string }[]> {
  const fails: { rel: string; reason: string }[] = []
  const run = await importSiteSchema(root, php, path.join(root, MANIFEST_REL))
  if (!run.ok) return [{ rel: MANIFEST_REL, reason: `清单重新导入失败：${run.out.slice(0, 400)}` }]
  fs.rmSync(path.join(root, 'runtime', 'temp'), { recursive: true, force: true })
  const channels = manifestOf(root).channels || []
  const urls = pageUrls(root, pages)
  const searchPage = pages.find((p) => p.stem === 'search')
  if (searchPage) urls.push({ rel: searchPage.rel, url: '/search?q=a' })
  for (let i = 0; i < urls.length; i++) {
    const { rel, url } = urls[i]
    const res = await get(host, url)
    const err = pageError(res.text)
    if (res.status !== 200 || err) fails.push({ rel, reason: `打开 ${url} 返回 ${res.status}${err ? `：${err}` : ''}` })
    else if (/\{jz:/.test(res.text)) fails.push({ rel, reason: `${url} 页面上还有没解析的 {jz:*} 标签，标签写法不对（属性都要写值，比如 list="1"）` })
    const ch = channels.find((c) => c.show_tpl && `/${c.diyname}` === url)
    const showRel = ch && pages.find((p) => p.stem === ch.show_tpl)?.rel
    const detail = ch && res.text.match(new RegExp(`href="(/${ch.diyname}/\\d+)"`))
    if (showRel && detail) urls.push({ rel: showRel, url: detail[1] })
  }
  for (const form of manifestOf(root).forms || []) {
    if (!form.diyname) continue
    const res = await get(host, `/jzform/${form.diyname}`, 'jz_hp=bot')
    if (res.status !== 200 || !/"code"\s*:\s*1/.test(res.text)) fails.push({ rel: MANIFEST_REL, reason: `表单 ${form.diyname} 提交地址不通（${res.status}）` })
  }
  const forms = new Map((manifestOf(root).forms || []).filter((f) => f.diyname).map((f) => [f.diyname as string, f.fields || []]))
  for (const file of htmlFiles(path.join(root, 'application', 'index', 'view', 'jz'))) {
    const rel = path.relative(root, file).replace(/\\/g, '/')
    const reason = formFieldIssues(read(root, rel), forms)
    if (reason) fails.push({ rel: MANIFEST_REL, reason: `模板 ${rel} ${reason}` })
  }
  for (const reason of dataIssues(root)) fails.push({ rel: MANIFEST_REL, reason })
  const shows = new Set(channels.map((c) => c.show_tpl).filter(Boolean))
  for (const p of pages) {
    const left = hardText(read(root, p.rel))
    if (!left.length) continue
    const where = shows.has(p.stem)
      ? '这是详情模板：每篇不一样的内容做成字段（多条的用 {jz:lines name="字段名"} 循环一条原型，单项用 {jz:field}），清单里给模型加上同名字段，contents 每篇照原型填；每篇都一样的说明用 {jz:text}'
      : '每段换成 {jz:text}，default 填原型原文'
    fails.push({ rel: p.rel, reason: `还有 ${left.length} 处写死的文字，后台改不了：${left.slice(0, 6).map((t) => `「${t.slice(0, 30)}」`).join('')}。${where}` })
  }
  return fails
}

export async function runDevAdmin(doneNames: string[] = [], _hardcoded: { page: string; words: string[] }[] = []): Promise<Result> {
  const site = readLocalSite()
  const files: string[] = []
  const finished = doneNames.filter((n) => STEPS.includes(n))
  const stop = (reason: string): Result => {
    noteStop(reason)
    emitDevWork({ coding: false, file: '', files, note: reason, done: false })
    return { files, summary: `还没开发完成。${reason}`, done: false, finished }
  }
  if (!site?.root) return stop('还没有站点目录')
  const root = site.root
  const php = await localPhpExe()
  if (!php) return stop('没找到 PHP，请先在面板里安装 PHP 7.4')
  const jz = await ensureJzcms(root, php)
  if (!jz.ok) return stop(jz.note)
  const pages: Page[] = protoTemplates()
  if (!pages.length) return stop('还没有确认过的原型页面')
  const backupDir = `runtime/jz-dev-backup/${new Date().toISOString().replace(/[:.]/g, '-')}`

  if (!finished.includes(STEP_SCHEMA)) {
    const err = await writeManifest(root, php, pages, files)
    if (err) return stop(err)
    finished.push(STEP_SCHEMA)
  }
  const targets = [...pages.map((p) => p.rel), ...COMMON].filter((rel) => fs.existsSync(path.join(root, rel)))
  if (!finished.includes(STEP_TAGS)) {
    for (const rel of targets) {
      if (/\{jz:/.test(read(root, rel))) continue
      const err = await tagOne(root, rel, read(root, rel), '', files, backupDir)
      if (err) return stop(err)
    }
    finished.push(STEP_TAGS)
  }
  for (const rel of targets) {
    const html = read(root, rel)
    const next = wechatTags(seoHead(html))
    if (next !== html) backupAndWrite(root, rel, next, backupDir)
  }
  if (targets.some((rel) => read(root, rel).includes('jz-wx-qr'))) ensureWechatSetting(root, backupDir)
  for (let round = 1; round <= 4; round++) {
    emitDevWork({ coding: true, file: '', files: [...files], note: `收尾检查（第 ${round} 次）` })
    const fails = await check(root, php, site.host, pages)
    if (!fails.length) {
      if (!finished.includes(STEP_CHECK)) finished.push(STEP_CHECK)
      emitDevWork({ coding: false, file: files[files.length - 1] || '', files, note: '', done: true })
      return {
        files,
        summary: `开发完成：结构清单已导入，${targets.length} 个模板已换成 {jz:*} 标签，前台 ${pageUrls(root, pages).length} 页都能打开。`,
        done: true,
        finished
      }
    }
    if (round === 4) return stop(`收尾检查没通过：${fails.map((f) => f.reason).join('；').slice(0, 800)}`)
    const manifestFails = fails.filter((f) => f.rel === MANIFEST_REL)
    if (manifestFails.length) {
      const err = await writeManifest(root, php, pages, files, manifestFails.map((f) => f.reason).join('\n\n'))
      if (err) return stop(err)
    }
    for (const fail of fails.filter((f) => f.rel !== MANIFEST_REL)) {
      const err = await tagOne(root, fail.rel, read(root, fail.rel), `收尾检查发现：${fail.reason}。只改出问题的地方。`, files, backupDir)
      if (err) return stop(err)
    }
  }
  return stop('收尾检查没通过')
}
