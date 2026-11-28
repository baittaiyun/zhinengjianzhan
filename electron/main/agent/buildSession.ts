import fs from 'fs'
import path from 'path'
import { Worker } from 'worker_threads'
import { accountDir, accountKey } from '../auth/userScope'
import { readVaultBuffer, readVaultText, vaultDataKey, writeVaultBuffer, writeVaultText } from '../auth/VaultService'
import { matchIndustryName } from '../../../src/components/build/industry-catalog'
type DevPlanOwner = { kind: 'site' | 'page-text' | 'article'; target: string; field: string }
type DevPlanEntry = { page: string; block: string; text: string; item?: number; owner: DevPlanOwner }
export type DevPlan = { at: string; protoHash: string; entries: DevPlanEntry[]; degraded?: boolean }
import { normalizePageLinks } from '../../../src/utils/protoNav'
import { fillItems, formWishes } from '../../../src/utils/protoMarks'

export type ChatSwatch = { label: string; color: string }
export type ChatPalette = { id?: string; title: string; colors: ChatSwatch[] }
export type ChatColumns = { title: string; items: string[] }
export type ChatImage = { title: string; file?: string; src?: string }

export type ChatMsg = {
  id?: string
  role: 'ai' | 'user'
  text: string
  think?: string
  reasoning?: string
  palettes?: ChatPalette[]
  columns?: ChatColumns
  images?: ChatImage[]
  paletteSettled?: boolean
  files?: { name: string }[]
  docText?: string
}

export type PanelColumn = { name: string; children?: PanelColumn[] }
export type PanelPage = { name: string; kind: string; brief: string }

export type ConfirmedNeedSpec = {
  at: string
  from: 'need' | 'proto'
  brand: string
  industry: string
  styleId: string
  slogan: string
  audience: '' | 'b' | 'c' | 'both'
  reference: string
  notes: string
  columns: PanelColumn[]
  colors: { label: string; color: string }[]
  pages: PanelPage[]
  must?: string[]
  mustNot?: string[]
}

export type NeedPanelState = {
  brand: string
  industry: string
  styleId: string
  slogan: string
  audience: '' | 'b' | 'c' | 'both'
  reference: string
  notes: string
  columns: PanelColumn[]
  colors: { label: string; color: string }[]
  pages: PanelPage[]
  protoChanges: string
  devChanges: string
  confirmedSpec: ConfirmedNeedSpec | null
  needBaseline: ConfirmedNeedSpec | null
  protoSpec: ConfirmedNeedSpec | null
  devSpec: ConfirmedNeedSpec | null
  wechat: string
  wechatQr: string
  wechatMode: WechatMode
  /** 联系与资料：电话、地址、工作时间、邮箱、备案号；logo 是站点 images 目录里的文件名 */
  phone: string
  address: string
  hours: string
  email: string
  icp: string
  logo: string
  scaffold: ScaffoldState | null
  must: string[]
  mustNot: string[]
  purpose: string
  heroStyle: HeroStyle
  settled: NeedSettled
  pending: NeedPending
}

/** 首屏形式：hero 左字右图分栏，banner 整屏大图 */
export type HeroStyle = '' | 'hero' | 'banner'
/** 用户点过头的项（程序记，不靠聊天记录猜） */
export type NeedSettled = { columns?: boolean; pages?: boolean; firstScreen?: boolean; style?: boolean; extrasAsked?: boolean }
/** AI 刚提了一版、还等用户点头的项 */
export type NeedPending = '' | 'columns' | 'pages' | 'firstScreen' | 'style'

/** 右侧「技术脚手架」的选择：建站系统、CSS 框架、统计方案与 ID、SEO/GEO 勾选；null 表示用户没动过，界面按默认 */
export type ScaffoldState = {
  cms: string
  css: string
  analytics: string
  analyticsToken: string
  seo: Record<string, boolean>
  geo: Record<string, boolean>
}

/** 微信客服：client 用户传了二维码，placeholder 用程序占位码，none 不要微信，'' 还没选 */
export type WechatMode = '' | 'client' | 'placeholder' | 'none'

export type BuildChatPhase = 'need' | 'proto' | 'dev'
export type BuildPhase = 'need' | 'proto' | 'dev' | 'deploy'
export type DevMode = 'talk' | 'build' | 'bug'

export type PrototypePageRecord = { name: string; html: string; file?: string }

export type ProtoKitPage = { name: string; file: string; navFile: string; purpose: string }
export type ProtoKit = {
  siteMap: ProtoKitPage[]
  css: string
  header: string
  footer: string
  samples: string
  classes: string[]
  drafts: Record<string, string>
}

export type LocalSiteRecord = {
  name: string
  host: string
  root: string
  envName: string
  adminUser?: string
  adminPass?: string
  adminEntry?: string
}

type SessionFile = {
  messages: Record<BuildChatPhase, ChatMsg[]>
  panel: NeedPanelState
  phase: BuildPhase
  devMode?: DevMode
  selectedPaletteId?: string
  prototypeHtml?: string
  prototypePages?: PrototypePageRecord[]
  protoKit?: ProtoKit
  protoImages?: ProtoImagePrompt[]
  localSite?: LocalSiteRecord | null
  devProgress?: DevProgress
  devPlan?: DevPlan | null
  /** 扣子编程项目。只给原型预览用，开发阶段不读。shownAt 是这一次预览开始的时间。 */
  coze?: { projectId: string; projectUrl: string; previewUrl: string; shownAt?: number } | null
  /** agent：这一站的原型由本机工具循环画和改。空则仍按扣子或旧画页。 */
  protoBy?: 'agent' | ''
}

export type DevProgress = {
  copied: boolean
  finished: string[]
  done: boolean
}

export function emptyPanel(): NeedPanelState {
  return {
    brand: '',
    industry: '',
    styleId: '',
    slogan: '',
    audience: '',
    reference: '',
    notes: '',
    columns: [{ name: '首页', children: [] }],
    colors: [],
    pages: [],
    protoChanges: '',
    devChanges: '',
    confirmedSpec: null,
    needBaseline: null,
    protoSpec: null,
    devSpec: null,
    wechat: '',
    wechatQr: '',
    wechatMode: '',
    phone: '',
    address: '',
    hours: '',
    email: '',
    icp: '',
    logo: '',
    scaffold: null,
    must: [],
    mustNot: [],
    purpose: '',
    heroStyle: '',
    settled: {},
    pending: ''
  }
}

function normalizeScaffold(value: unknown): ScaffoldState | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const flags = (item: unknown): Record<string, boolean> => {
    if (!item || typeof item !== 'object') return {}
    return Object.fromEntries(Object.entries(item as Record<string, unknown>).map(([key, on]) => [key, on === true]))
  }
  return {
    cms: typeof row.cms === 'string' ? row.cms : '',
    css: typeof row.css === 'string' ? row.css : '',
    analytics: typeof row.analytics === 'string' ? row.analytics : '',
    analyticsToken: typeof row.analyticsToken === 'string' ? row.analyticsToken : '',
    seo: flags(row.seo),
    geo: flags(row.geo)
  }
}

function normalizeHeroStyle(value: unknown): HeroStyle {
  return value === 'hero' || value === 'banner' ? value : ''
}

function normalizePending(value: unknown): NeedPending {
  return value === 'columns' || value === 'pages' || value === 'firstScreen' || value === 'style' ? value : ''
}

function normalizeSettled(value: unknown): NeedSettled {
  const row = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const out: NeedSettled = {}
  for (const key of ['columns', 'pages', 'firstScreen', 'style', 'extrasAsked'] as const) {
    if (row[key] === true) out[key] = true
  }
  return out
}

function hexColor(value: unknown): string {
  const matched = String(value || '').trim().match(/^#?([0-9a-fA-F]{6})$/)
  return matched ? `#${matched[1].toUpperCase()}` : ''
}

function cloneSpec(spec: ConfirmedNeedSpec, from: 'need' | 'proto'): ConfirmedNeedSpec {
  return {
    at: new Date().toISOString(),
    from,
    brand: spec.brand,
    industry: spec.industry,
    styleId: spec.styleId,
    slogan: spec.slogan,
    audience: spec.audience,
    reference: spec.reference,
    notes: spec.notes,
    must: [...(spec.must || [])],
    mustNot: [...(spec.mustNot || [])],
    columns: spec.columns.map((item) => ({ ...item })),
    colors: spec.colors.map((item) => ({ ...item })),
    pages: spec.pages.map((item) => ({ ...item }))
  }
}

function mergeSpecPages(prev: PanelPage[], patch: PanelPage[]): PanelPage[] {
  const byName = new Map(prev.map((page) => [page.name, page]))
  for (const page of patch) {
    if (!page?.name) continue
    const old = byName.get(page.name)
    byName.set(page.name, {
      name: page.name,
      kind: page.kind || old?.kind || '',
      brief: page.brief || old?.brief || ''
    })
  }
  const names = prev.map((page) => page.name)
  for (const page of patch) if (page?.name && !names.includes(page.name)) names.push(page.name)
  return names.map((name) => byName.get(name)).filter((page): page is PanelPage => Boolean(page))
}

function appendChangeLine(prev: string, line: string): string {
  const bit = line.trim()
  const base = (prev || '').trim()
  if (!bit) return base
  const rows = base ? base.split('\n').map((row) => row.trim()) : []
  if (rows.includes(bit)) return base
  return base ? `${base}\n${bit}` : bit
}

function splitMovedNotes(notes: string, protoChanges: string): { notes: string; protoChanges: string } {
  const kept: string[] = []
  let proto = protoChanges || ''
  for (const line of (notes || '').split('\n')) {
    const bit = line.trim()
    if (!bit) continue
    if (bit.startsWith('已改动')) proto = appendChangeLine(proto, bit)
    else kept.push(bit)
  }
  return { notes: kept.join('\n'), protoChanges: proto }
}

function snapshotConfirmed(panel: NeedPanelState, from: 'need' | 'proto'): ConfirmedNeedSpec {
  return {
    at: new Date().toISOString(),
    from,
    brand: panel.brand,
    industry: panel.industry,
    styleId: panel.styleId,
    slogan: panel.slogan,
    audience: panel.audience,
    reference: panel.reference,
    notes: panel.notes,
    must: [...(panel.must || [])],
    mustNot: [...(panel.mustNot || [])],
    columns: panel.columns,
    colors: panel.colors,
    pages: panel.pages
  }
}

function isPanelPage(item: unknown): item is PanelPage {
  if (!item || typeof item !== 'object') return false
  const row = item as PanelPage
  return Boolean(String(row.name || '').trim() && String(row.brief || '').trim())
}

function mergeAboutAndContact(columns: PanelColumn[]): PanelColumn[] {
  const about = columns.find((item) => item.name.trim() === '关于我们')
  const contact = columns.find((item) => item.name.trim() === '联系我们')
  if (!about || !contact) return columns
  return columns.filter((item) => item !== contact)
}

let activeSiteId = ''
let boundAccount = ''

function sitesRoot(): string {
  const key = accountKey() || '_signedout'
  if (key !== boundAccount) {
    boundAccount = key
    activeSiteId = ''
  }
  return path.join(accountDir(), 'sites')
}

function sessionPath(id: string): string {
  return path.join(sitesRoot(), id, 'session.json')
}

const PAGE_FILE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.html$/

function protoPagesDir(id: string): string {
  return path.join(sitesRoot(), id, 'proto-pages')
}

function pageDiskName(page: { file?: string }, index: number): string {
  const file = String(page.file || '').trim().toLowerCase()
  return PAGE_FILE.test(file) ? file : `p${index}.html`
}

const bodyStamp = new Map<string, string>()

function stampOf(html: string): string {
  return `${html.length}:${html.slice(0, 32)}:${html.slice(-32)}`
}

function rememberBody(id: string, name: string, html: string): void {
  bodyStamp.set(`${id}/${name}`, stampOf(html))
}

function forgetBodies(id: string): void {
  for (const key of [...bodyStamp.keys()]) {
    if (key.startsWith(`${id}/`)) bodyStamp.delete(key)
  }
  try {
    fs.rmSync(protoPagesDir(id), { recursive: true, force: true })
  } catch {
    /* 目录不在也没关系 */
  }
}

/** 页 HTML 单独落盘。没变的不重写。 */
function ensureBodies(id: string, file: SessionFile): void {
  const dir = protoPagesDir(id)
  ;(file.prototypePages || []).forEach((page, index) => {
    const html = page.html || ''
    if (!html.includes('<')) return
    const name = pageDiskName(page, index)
    page.file = name
    const key = `${id}/${name}`
    const stamp = stampOf(html)
    if (bodyStamp.get(key) === stamp) return
    writeVaultText(path.join(dir, name), html)
    bodyStamp.set(key, stamp)
  })
  const home = file.prototypeHtml || ''
  if (!home.includes('<')) return
  const key = `${id}/home.html`
  const stamp = stampOf(home)
  if (bodyStamp.get(key) === stamp) return
  writeVaultText(path.join(dir, 'home.html'), home)
  bodyStamp.set(key, stamp)
}

function slimMessage(message: ChatMsg): ChatMsg {
  const next: ChatMsg = { ...message }
  delete next.reasoning
  delete next.think
  if (next.images?.some((image) => image.src?.startsWith('data:'))) {
    next.images = next.images.map((image) => {
      if (!image.src?.startsWith('data:')) return image
      const copy = { ...image }
      delete copy.src
      return copy
    })
  }
  return next
}

/** 会话 JSON 只留需求、对话正文和页名。正文在 proto-pages，样板在 proto-kit.json，思考过程不进会话。 */
function slimForDisk(file: SessionFile): SessionFile {
  const { protoKit: _kit, ...rest } = file
  return {
    ...rest,
    messages: {
      need: (file.messages.need || []).map(slimMessage),
      proto: (file.messages.proto || []).map(slimMessage),
      dev: (file.messages.dev || []).map(slimMessage)
    },
    prototypeHtml: '',
    prototypePages: (file.prototypePages || []).map((page, index) => ({
      name: page.name,
      file: pageDiskName(page, index),
      html: ''
    }))
  }
}

function hydratePages(id: string, pages: PrototypePageRecord[]): PrototypePageRecord[] {
  const dir = protoPagesDir(id)
  return pages.map((page, index) => {
    const name = pageDiskName(page, index)
    if (page.html && page.html.includes('<')) {
      rememberBody(id, name, page.html)
      return page.file === name ? page : { ...page, file: name }
    }
    const html = readVaultText(path.join(dir, name)) || ''
    if (!html.includes('<')) return page
    rememberBody(id, name, html)
    return { ...page, file: name, html }
  })
}

function emptySession(): SessionFile {
  return {
    messages: { need: [], proto: [], dev: [] },
    panel: emptyPanel(),
    phase: 'need',
    devMode: 'build',
    localSite: null,
    devProgress: { copied: false, finished: [], done: false }
  }
}

function normalizeDevMode(value: unknown): DevMode {
  return value === 'talk' || value === 'bug' ? value : 'build'
}

function normalizeLocalSite(raw: Partial<SessionFile> | null | undefined): LocalSiteRecord | null {
  const row = raw?.localSite
  if (!row || typeof row !== 'object') return null
  const host = String(row.host || '').trim()
  const root = String(row.root || '').trim()
  if (!host || !root) return null
  const site: LocalSiteRecord = {
    name: String(row.name || host).trim() || host,
    host,
    root,
    envName: String(row.envName || '').trim()
  }
  for (const key of ['adminUser', 'adminPass', 'adminEntry'] as const) {
    const value = String(row[key] || '').trim()
    if (value) site[key] = value
  }
  return site
}

function messageSeq(id?: string): number {
  const matched = String(id || '').trim().match(/^m(\d+)$/)
  return matched ? Number(matched[1]) : 0
}

function isOfferPalette(palette: ChatPalette): boolean {
  const title = String(palette.title || '').trim()
  if (!title || title.length > 16) return false
  if (/[{}"']|：主色|色号要/.test(title)) return false
  return (palette.colors?.length || 0) >= 3
}

export function withPaletteIds(messageId: string, palettes?: ChatPalette[]): ChatPalette[] | undefined {
  if (!palettes?.length) return palettes
  const offers = palettes.filter(isOfferPalette)
  if (!offers.length) return undefined
  return offers.map((palette, index) => ({
    ...palette,
    id: palette.id || `${messageId}-${index + 1}`
  }))
}

export function nextMessageId(messages: ChatMsg[]): string {
  let max = 0
  for (const item of messages) {
    const seq = messageSeq(item.id)
    if (seq > max) max = seq
  }
  return `m${max + 1}`
}

export function stampMessageIds(messages: ChatMsg[]): { messages: ChatMsg[]; changed: boolean } {
  let max = 0
  for (const item of messages) {
    const seq = messageSeq(item.id)
    if (seq > max) max = seq
  }
  let changed = false
  const next = messages.map((item) => {
    let id = item.id
    if (!id) {
      max += 1
      id = `m${max}`
      changed = true
    }
    const palettes = withPaletteIds(id, item.palettes)
    if ((item.palettes?.length || 0) !== (palettes?.length || 0)) changed = true
    if (palettes?.some((palette, index) => palette.id !== item.palettes?.[index]?.id)) changed = true
    if (id === item.id && palettes === item.palettes) return item
    return { ...item, id, palettes }
  })
  return { messages: next, changed }
}

function stampSession(file: SessionFile): { file: SessionFile; changed: boolean } {
  const need = stampMessageIds(file.messages.need)
  const proto = stampMessageIds(file.messages.proto)
  const dev = stampMessageIds(file.messages.dev)
  const changed = need.changed || proto.changed || dev.changed
  return {
    changed,
    file: changed
      ? { ...file, messages: { need: need.messages, proto: proto.messages, dev: dev.messages } }
      : file
  }
}

function normalize(raw: Partial<SessionFile> | null | undefined): SessionFile {
  const phase = raw?.phase
  const moved = splitMovedNotes(
    typeof raw?.panel?.notes === 'string' ? raw.panel.notes : '',
    typeof raw?.panel?.protoChanges === 'string' ? raw.panel.protoChanges : ''
  )
  const nextPhase = phase === 'proto' || phase === 'dev' || phase === 'deploy' ? phase : 'need'
  const panel: NeedPanelState = {
    ...emptyPanel(),
    ...raw?.panel,
    reference: typeof raw?.panel?.reference === 'string' ? raw.panel.reference : '',
    notes: moved.notes,
    protoChanges: moved.protoChanges,
    devChanges: typeof raw?.panel?.devChanges === 'string' ? raw.panel.devChanges : '',
    confirmedSpec: raw?.panel?.confirmedSpec?.pages ? raw.panel.confirmedSpec : null,
    columns: mergeAboutAndContact(
      raw?.panel?.columns?.length ? raw.panel.columns : emptyPanel().columns
    ),
    colors: Array.isArray(raw?.panel?.colors) ? raw.panel.colors : [],
    pages: Array.isArray(raw?.panel?.pages) ? raw.panel.pages.filter(isPanelPage) : [],
    wechat: typeof raw?.panel?.wechat === 'string' ? raw.panel.wechat : '',
    wechatQr: typeof raw?.panel?.wechatQr === 'string' ? raw.panel.wechatQr : '',
    phone: typeof raw?.panel?.phone === 'string' ? raw.panel.phone : '',
    address: typeof raw?.panel?.address === 'string' ? raw.panel.address : '',
    hours: typeof raw?.panel?.hours === 'string' ? raw.panel.hours : '',
    email: typeof raw?.panel?.email === 'string' ? raw.panel.email : '',
    icp: typeof raw?.panel?.icp === 'string' ? raw.panel.icp : '',
    logo: typeof raw?.panel?.logo === 'string' ? raw.panel.logo : '',
    scaffold: normalizeScaffold(raw?.panel?.scaffold),
    must: wishList(raw?.panel?.must),
    mustNot: wishList(raw?.panel?.mustNot),
    wechatMode: ['client', 'placeholder', 'none'].includes(String(raw?.panel?.wechatMode)) ? (raw!.panel!.wechatMode as WechatMode) : '',
    purpose: typeof raw?.panel?.purpose === 'string' ? raw.panel.purpose : '',
    heroStyle: normalizeHeroStyle(raw?.panel?.heroStyle),
    settled: normalizeSettled(raw?.panel?.settled),
    pending: normalizePending(raw?.panel?.pending)
  }
  // 老存档：已经进过原型或已有页面说明的站，栏目和各页都算点过头
  if (nextPhase !== 'need' || panel.pages.length) panel.settled = { ...panel.settled, columns: true, pages: true }
  if (nextPhase !== 'need') panel.settled = { ...panel.settled, firstScreen: true, style: true, extrasAsked: true }
  const frozenNeed = raw?.panel?.needBaseline?.pages
    ? raw.panel.needBaseline
    : raw?.panel?.confirmedSpec?.from === 'need' && raw.panel.confirmedSpec.pages
      ? raw.panel.confirmedSpec
      : null
  panel.needBaseline = frozenNeed || (nextPhase !== 'need' ? snapshotConfirmed(panel, 'need') : null)
  panel.protoSpec = raw?.panel?.protoSpec?.pages ? raw.panel.protoSpec : null
  panel.devSpec = raw?.panel?.devSpec?.pages ? raw.panel.devSpec : null
  panel.confirmedSpec = panel.needBaseline
  return {
    messages: {
      need: Array.isArray(raw?.messages?.need) ? raw.messages.need : [],
      proto: Array.isArray(raw?.messages?.proto) ? raw.messages.proto : [],
      dev: Array.isArray(raw?.messages?.dev) ? raw.messages.dev : []
    },
    panel,
    phase: phase === 'proto' || phase === 'dev' || phase === 'deploy' ? phase : 'need',
    devMode: normalizeDevMode(raw?.devMode),
    selectedPaletteId: raw?.selectedPaletteId || '',
    prototypeHtml: typeof raw?.prototypeHtml === 'string' ? raw.prototypeHtml : '',
    prototypePages: Array.isArray(raw?.prototypePages)
      ? raw.prototypePages
          .filter((row) => row && typeof row === 'object' && String((row as PrototypePageRecord).name || '').trim())
          .map((row) => {
            const file = String((row as PrototypePageRecord).file || '').trim().toLowerCase()
            const english = /^[a-z0-9]+(?:-[a-z0-9]+)*\.html$/.test(file) ? file : ''
            return {
              name: String((row as PrototypePageRecord).name).trim(),
              html: String((row as PrototypePageRecord).html || ''),
              ...(english ? { file: english } : {})
            }
          })
          .filter((row) => row.html.includes('<') || row.file)
      : [],
    protoKit: normalizeProtoKit(raw?.protoKit),
    localSite: normalizeLocalSite(raw),
    devProgress: normalizeDevProgress(raw?.devProgress),
    devPlan: normalizeDevPlan(raw?.devPlan),
    coze: normalizeCoze(raw?.coze),
    protoBy: raw?.protoBy === 'agent' ? 'agent' : ''
  }
}

function normalizeCoze(raw: unknown): SessionFile['coze'] {
  if (!raw || typeof raw !== 'object') return null
  const row = raw as { projectId?: unknown; projectUrl?: unknown; previewUrl?: unknown; shownAt?: unknown }
  const projectId = String(row.projectId || '').trim()
  if (!projectId) return null
  const shownAt = Number(row.shownAt)
  return {
    projectId,
    projectUrl: String(row.projectUrl || '').trim(),
    previewUrl: String(row.previewUrl || '').trim(),
    ...(Number.isFinite(shownAt) && shownAt > 0 ? { shownAt } : {})
  }
}

function normalizeDevProgress(raw: unknown): DevProgress {
  const row = raw && typeof raw === 'object' ? (raw as Partial<DevProgress>) : {}
  const finished = Array.isArray(row.finished) ? row.finished.map((item) => String(item).trim()).filter(Boolean) : []
  return { copied: Boolean(row.copied), finished: [...new Set(finished)], done: Boolean(row.done) }
}

function normalizeDevPlan(raw: unknown): DevPlan | null {
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Partial<DevPlan>
  const entries = Array.isArray(row.entries)
    ? row.entries
        .map((item) => {
          if (!item || typeof item !== 'object') return null
          const entry = item as Record<string, unknown>
          const ownerRaw = entry.owner && typeof entry.owner === 'object' ? (entry.owner as Record<string, unknown>) : {}
          const kind = String(ownerRaw.kind || '')
          if (kind !== 'site' && kind !== 'page-text' && kind !== 'article') return null
          const text = String(entry.text || '').trim()
          if (!text) return null
          return {
            page: String(entry.page || '').trim() || '未命名页',
            block: String(entry.block || '').trim() || '正文',
            text,
            ...(Number(entry.item) >= 1 ? { item: Math.floor(Number(entry.item)) } : {}),
            owner: {
              kind: kind as DevPlan['entries'][number]['owner']['kind'],
              target: String(ownerRaw.target || '').trim(),
              field: String(ownerRaw.field || '').trim()
            }
          }
        })
        .filter((item): item is DevPlan['entries'][number] => Boolean(item))
    : []
  const protoHash = String(row.protoHash || '').trim()
  // 允许「有效哈希 + 空 entries」（无写死中文的站）；哈希空才丢弃
  if (!protoHash) return null
  return {
    at: String(row.at || ''),
    protoHash,
    entries,
    degraded: Boolean((row as { degraded?: boolean }).degraded)
  }
}

export function readDevProgress(): DevProgress {
  return load().devProgress || { copied: false, finished: [], done: false }
}

export function writeDevProgress(next: DevProgress): DevProgress {
  const file = load()
  file.devProgress = normalizeDevProgress(next)
  save(file)
  return file.devProgress
}

export function readDevPlan(): DevPlan | null {
  return load().devPlan || null
}

export function writeDevPlan(next: DevPlan | null): DevPlan | null {
  const file = load()
  file.devPlan = next ? normalizeDevPlan(next) : null
  save(file)
  return file.devPlan || null
}

export function readLocalSite(): LocalSiteRecord | null {
  return load().localSite || null
}

export function writeLocalSite(site: LocalSiteRecord | null): LocalSiteRecord | null {
  const file = load()
  file.localSite = site
  save(file)
  return site
}

function finishSession(id: string, raw: Partial<SessionFile>, keep: boolean): SessionFile {
  const file = stampSession(normalize(raw)).file
  return keep ? remember(id, file) : file
}

function readSessionFile(id: string): SessionFile {
  try {
    const text = readVaultText(sessionPath(id))
    if (!text) return emptySession()
    return finishSession(id, JSON.parse(text) as Partial<SessionFile>, false)
  } catch {
    return emptySession()
  }
}

function parseOffThread(id: string): Promise<unknown> {
  const key = vaultDataKey()
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      [
        'const { parentPort, workerData } = require("worker_threads");',
        'const crypto = require("crypto");',
        'const fs = require("fs");',
        'const path = require("path");',
        'const PAGE = /^[a-z0-9]+(?:-[a-z0-9]+)*\\.html$/;',
        'function openText(blob, key) {',
        '  if (!key || blob.length < 32 || blob.subarray(0, 4).toString() !== "JZV1") return blob.toString("utf8");',
        '  const iv = blob.subarray(4, 16);',
        '  const tag = blob.subarray(16, 32);',
        '  const enc = blob.subarray(32);',
        '  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);',
        '  decipher.setAuthTag(tag);',
        '  return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");',
        '}',
        'function seal(plain, key) {',
        '  const iv = crypto.randomBytes(12);',
        '  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);',
        '  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);',
        '  const tag = cipher.getAuthTag();',
        '  return Buffer.concat([Buffer.from("JZV1"), iv, tag, enc]);',
        '}',
        'function pageName(page, index) {',
        '  const file = String(page && page.file || "").trim().toLowerCase();',
        '  return PAGE.test(file) ? file : "p" + index + ".html";',
        '}',
        'function writeSealed(dest, plain, key) {',
        '  fs.mkdirSync(path.dirname(dest), { recursive: true });',
        '  const tmp = dest + ".tmp";',
        '  fs.writeFileSync(tmp, seal(plain, key));',
        '  fs.rmSync(dest, { force: true });',
        '  fs.renameSync(tmp, dest);',
        '}',
        'function writeBody(dir, name, html, key) {',
        '  writeSealed(path.join(dir, name), html, key);',
        '}',
        'function shedHeavy(data, key, dir) {',
        '  let chars = 0;',
        '  const messages = data.messages && typeof data.messages === "object" ? data.messages : {};',
        '  Object.keys(messages).forEach(function (phase) {',
        '    const list = messages[phase];',
        '    if (!Array.isArray(list)) return;',
        '    list.forEach(function (message) {',
        '      if (!message || typeof message !== "object") return;',
        '      if (typeof message.reasoning === "string") { chars += message.reasoning.length; delete message.reasoning; }',
        '      if (typeof message.think === "string") { chars += message.think.length; delete message.think; }',
        '      if (!Array.isArray(message.images)) return;',
        '      message.images.forEach(function (image) {',
        '        if (!image || typeof image.src !== "string" || image.src.indexOf("data:") !== 0) return;',
        '        chars += image.src.length;',
        '        delete image.src;',
        '      });',
        '    });',
        '  });',
        '  if (data.protoKit && key) {',
        '    const raw = JSON.stringify(data.protoKit);',
        '    chars += raw.length;',
        '    writeSealed(path.join(dir, "..", "proto-kit.json"), raw, key);',
        '    delete data.protoKit;',
        '  }',
        '  return chars;',
        '}',
        'try {',
        '  const key = workerData.keyB64 ? Buffer.from(workerData.keyB64, "base64") : null;',
        '  const data = JSON.parse(openText(fs.readFileSync(workerData.file), key));',
        '  const dir = workerData.dir;',
        '  let htmlChars = 0;',
        '  const jobs = [];',
        '  const pages = Array.isArray(data.prototypePages) ? data.prototypePages : [];',
        '  pages.forEach(function (page, index) {',
        '    if (!page || typeof page.html !== "string" || page.html.indexOf("<") < 0) return;',
        '    jobs.push({ name: pageName(page, index), html: page.html });',
        '    htmlChars += page.html.length;',
        '  });',
        '  if (typeof data.prototypeHtml === "string" && data.prototypeHtml.indexOf("<") >= 0) {',
        '    jobs.push({ name: "home.html", html: data.prototypeHtml });',
        '    htmlChars += data.prototypeHtml.length;',
        '  }',
        '  if (key && jobs.length) {',
        '    for (let i = 0; i < jobs.length; i++) writeBody(dir, jobs[i].name, jobs[i].html, key);',
        '    pages.forEach(function (page, index) {',
        '      if (!page || typeof page.html !== "string" || page.html.indexOf("<") < 0) return;',
        '      page.file = pageName(page, index);',
        '      page.html = "";',
        '    });',
        '    if (typeof data.prototypeHtml === "string" && data.prototypeHtml.indexOf("<") >= 0) data.prototypeHtml = "";',
        '    data.__jzBodies = 1;',
        '  }',
        '  const shed = shedHeavy(data, key, dir);',
        '  data.__jzHtmlChars = htmlChars;',
        '  data.__jzShed = shed;',
        '  if (key && (htmlChars > 0 || shed > 0)) {',
        '    const copy = Object.assign({}, data);',
        '    delete copy.__jzBodies;',
        '    delete copy.__jzHtmlChars;',
        '    delete copy.__jzShed;',
        '    writeSealed(workerData.file, JSON.stringify(copy), key);',
        '  }',
        '  parentPort.postMessage(data);',
        '} catch (error) {',
        '  parentPort.postMessage({ __jzParseError: String(error && error.message || error) });',
        '}'
      ].join('\n'),
      {
        eval: true,
        workerData: {
          file: sessionPath(id),
          keyB64: key ? key.toString('base64') : '',
          dir: protoPagesDir(id)
        }
      }
    )
    const done = (error?: Error, value?: unknown) => {
      void worker.terminate()
      if (error) reject(error)
      else resolve(value)
    }
    worker.once('message', (value: unknown) => {
      if (value && typeof value === 'object' && '__jzParseError' in value) {
        done(new Error(String((value as { __jzParseError: string }).__jzParseError)))
        return
      }
      done(undefined, value)
    })
    worker.once('error', (error) => done(error))
  })
}

async function readSessionFileAsync(id: string): Promise<SessionFile> {
  if (memory && memoryId === id) return memory
  try {
    if (!fs.existsSync(sessionPath(id))) return remember(id, emptySession())
    const raw = (await parseOffThread(id)) as Partial<SessionFile> & {
      __jzBodies?: number
      __jzHtmlChars?: number
      __jzShed?: number
    }
    const bodies = raw.__jzBodies === 1
    const htmlChars = Number(raw.__jzHtmlChars || 0)
    const shed = Number(raw.__jzShed || 0)
    delete raw.__jzBodies
    delete raw.__jzHtmlChars
    delete raw.__jzShed
    if (htmlChars > 0) console.log('[session] 页面正文', htmlChars, '字', bodies ? '已拆出' : '仍在存档里')
    if (shed > 0) console.log('[session] 思考过程和样板已拆出', shed, '字')
    const file = finishSession(id, raw, true)
    if (bodies) {
      try {
        writeSessionFile(id, slimForDisk(file))
      } catch (error) {
        console.warn('[session] 瘦身没写上', error instanceof Error ? error.message : error)
      }
    }
    return file
  } catch (error) {
    console.warn('[session] 打开失败', error instanceof Error ? error.message : error)
    try {
      const text = readVaultText(sessionPath(id))
      if (!text) return remember(id, emptySession())
      return finishSession(id, JSON.parse(text) as Partial<SessionFile>, true)
    } catch {
      return memory && memoryId === id ? memory : remember(id, emptySession())
    }
  }
}

function writeSessionFile(id: string, file: SessionFile): void {
  const dir = path.dirname(sessionPath(id))
  fs.mkdirSync(dir, { recursive: true })
  writeVaultText(sessionPath(id), JSON.stringify(file))
}

let memoryId = ''
let memory: SessionFile | null = null

function remember(id: string, file: SessionFile): SessionFile {
  memoryId = id
  memory = file
  return file
}

function requireSite(): string {
  if (!activeSiteId) throw new Error('还没有打开站点')
  return activeSiteId
}

function load(): SessionFile {
  const id = requireSite()
  if (memory && memoryId === id) return memory
  return remember(id, readSessionFile(id))
}

function save(file: SessionFile): void {
  const id = requireSite()
  remember(id, file)
  ensureBodies(id, file)
  writeSessionFile(id, slimForDisk(file))
}

export function peekSiteSession(id: string): SessionFile {
  if (memory && memoryId === id) return memory
  return readSessionFile(id)
}

export function createSiteSession(id: string): SessionFile {
  const session = emptySession()
  writeSessionFile(id, session)
  activeSiteId = id
  return remember(id, session)
}

export function openSiteSession(id: string): SessionFile {
  if (memory && memoryId === id) {
    activeSiteId = id
    return memory
  }
  const session = readSessionFile(id)
  if (!fs.existsSync(sessionPath(id))) {
    try {
      writeSessionFile(id, session)
    } catch {
      /* 还没登录时写不进去，窗口仍要能打开 */
    }
  }
  activeSiteId = id
  return remember(id, session)
}

export async function openSiteSessionAsync(id: string): Promise<SessionFile> {
  if (memory && memoryId === id) {
    activeSiteId = id
    return memory
  }
  const session = await readSessionFileAsync(id)
  if (!fs.existsSync(sessionPath(id))) {
    try {
      writeSessionFile(id, session)
    } catch {
      /* 还没登录时写不进去，窗口仍要能打开 */
    }
  }
  activeSiteId = id
  return remember(id, session)
}

export function removeSiteSession(id: string): void {
  try {
    fs.rmSync(path.join(sitesRoot(), id), { recursive: true, force: true })
  } catch {
    // already gone
  }
  if (activeSiteId === id) activeSiteId = ''
  if (memoryId === id) {
    memoryId = ''
    memory = null
  }
}

export function currentSiteId(): string {
  return activeSiteId
}

export function saveChatImage(bytes: Buffer, title: string): string {
  const id = requireSite()
  const dir = path.join(sitesRoot(), id, 'images')
  fs.mkdirSync(dir, { recursive: true })
  const ext = bytes[0] === 0x89 ? 'png' : bytes[0] === 0xff ? 'jpg' : 'png'
  const slug = title.replace(/[^\u4e00-\u9fa5\w]+/g, '').slice(0, 16) || 'img'
  const file = `${slug}-${Date.now().toString(36)}.${ext}`
  writeVaultBuffer(path.join(dir, file), bytes)
  return file
}

/** 需求面板上传的微信二维码，存进站点 images 目录 */
export function saveWechatQr(bytes: Buffer): NeedPanelState {
  const name = saveChatImage(bytes, '微信二维码')
  const file = load()
  file.panel = { ...file.panel, wechatQr: name, wechatMode: 'client' }
  save(file)
  return file.panel
}

/** 需求对话或面板上传的 Logo，存进站点 images 目录 */
export function saveLogo(bytes: Buffer): NeedPanelState {
  const name = saveChatImage(bytes, 'logo')
  const file = load()
  const notes = (file.panel.notes || '')
    .split('\n')
    .map((line) => (/^待补[:：]/.test(line.trim()) ? line.replace(/(Logo|logo|标志)(文件)?[、，,]?/g, '').replace(/[、，,]\s*$/, '') : line))
    .filter((line) => !/^待补[:：]\s*$/.test(line.trim()))
    .join('\n')
  file.panel = { ...file.panel, logo: name, notes }
  save(file)
  return file.panel
}

/** 用户传的 Logo（data URL），没传为空 */
export function logoSrc(panel: NeedPanelState): string {
  if (!panel.logo) return ''
  try {
    const full = path.join(sitesRoot(), requireSite(), 'images', path.basename(panel.logo))
    return fs.existsSync(full) ? fileToDataUrl(full) : ''
  } catch {
    return ''
  }
}

export function setWechatMode(mode: WechatMode): NeedPanelState {
  const file = load()
  file.panel = { ...file.panel, wechatMode: mode }
  save(file)
  return file.panel
}

/** 用户传的二维码（data URL），没传或没选「上传」时为空 */
export function wechatQrSrc(panel: NeedPanelState): string {
  if (panel.wechatMode !== 'client' || !panel.wechatQr) return ''
  try {
    const full = path.join(sitesRoot(), requireSite(), 'images', path.basename(panel.wechatQr))
    return fs.existsSync(full) ? fileToDataUrl(full) : ''
  } catch {
    return ''
  }
}

export function getSessionPhase(): BuildPhase {
  return load().phase
}

export function getDevMode(): DevMode {
  return normalizeDevMode(load().devMode)
}

export function setDevMode(next: DevMode): DevMode {
  const file = load()
  if (file.phase !== 'dev') return getDevMode()
  file.devMode = normalizeDevMode(next)
  save(file)
  return file.devMode
}

export function setSessionPhase(phase: BuildPhase): BuildPhase {
  const file = load()
  const prev = file.phase
  if (prev === 'need' && phase === 'proto' && !file.panel.needBaseline) {
    const base = snapshotConfirmed(file.panel, 'need')
    file.panel = { ...file.panel, needBaseline: base, confirmedSpec: base }
  }
  if (prev === 'proto' && phase === 'dev') {
    const base = file.panel.needBaseline || snapshotConfirmed(file.panel, 'need')
    const proto = file.panel.protoSpec || cloneSpec(base, 'proto')
    file.panel = {
      ...file.panel,
      needBaseline: base,
      protoSpec: proto,
      devSpec: file.panel.devSpec || cloneSpec(proto, 'proto')
    }
    file.devMode = 'build'
  }
  file.phase = phase
  save(file)
  return file.phase
}

export function applyStageSpec(kind: 'proto' | 'dev', patch: Partial<NeedPanelState>): NeedPanelState {
  const file = load()
  const base = file.panel.needBaseline || snapshotConfirmed(file.panel, 'need')
  const proto = file.panel.protoSpec || cloneSpec(base, 'proto')
  const target = kind === 'proto' ? proto : file.panel.devSpec || cloneSpec(proto, 'proto')
  const next = cloneSpec(target, kind === 'proto' ? 'proto' : 'proto')
  if (patch.pages?.length) next.pages = mergeSpecPages(next.pages, patch.pages.filter(isPanelPage))
  const prevNames = next.columns.map((item) => item.name)
  const nextNames = (patch.columns || []).map((item) => item.name)
  if (patch.columns?.length && prevNames.every((name) => nextNames.includes(name))) next.columns = patch.columns
  file.panel = {
    ...file.panel,
    needBaseline: base,
    protoSpec: kind === 'proto' ? next : proto,
    devSpec: kind === 'dev' ? next : file.panel.devSpec
  }
  save(file)
  return file.panel
}

export function appendNeedChange(kind: 'proto' | 'dev', line: string): NeedPanelState {
  const file = load()
  const key = kind === 'proto' ? 'protoChanges' : 'devChanges'
  file.panel = { ...file.panel, [key]: appendChangeLine(file.panel[key], line) }
  save(file)
  return file.panel
}

export function readPrototypeHtml(): string {
  const file = load()
  let html = ''
  if (file.prototypeHtml && file.prototypeHtml.includes('<')) html = file.prototypeHtml
  else {
    const id = requireSite()
    const home = readVaultText(path.join(protoPagesDir(id), 'home.html')) || ''
    if (home.includes('<')) {
      html = home
      rememberBody(id, 'home.html', home)
    } else {
      const pages = hydratePages(id, file.prototypePages || [])
      file.prototypePages = pages
      const found = pages.find((page) => page.name === '首页' && page.html.includes('<')) || pages.find((page) => page.html.includes('<'))
      html = found?.html || ''
    }
  }
  return html
}

export function writePrototypeHtml(html: string): string {
  const file = load()
  file.prototypeHtml = html
  save(file)
  return file.prototypeHtml || ''
}

/** 新开一次画页前清掉已经画过的页面和原型对话。需求本身不动。 */
export function clearStoredPrototype(): void {
  const id = requireSite()
  const file = load()
  file.prototypePages = []
  file.prototypeHtml = ''
  file.messages.proto = []
  file.protoBy = ''
  forgetBodies(id)
  save(file)
}

export function readCozeLink(): NonNullable<SessionFile['coze']> | null {
  return load().coze || null
}

export function writeCozeLink(link: NonNullable<SessionFile['coze']>): void {
  const file = load()
  file.coze = link
  save(file)
}

export function clearCozeLink(): void {
  const file = load()
  if (!file.coze) return
  delete file.coze
  save(file)
}

export function readProtoBy(): 'agent' | '' {
  return load().protoBy === 'agent' ? 'agent' : ''
}

export function writeProtoBy(value: 'agent' | ''): void {
  const file = load()
  file.protoBy = value === 'agent' ? 'agent' : ''
  save(file)
}

export function readPrototypePages(): PrototypePageRecord[] {
  const id = requireSite()
  const file = load()
  const pages = hydratePages(id, file.prototypePages || [])
  file.prototypePages = pages
  return pages.filter((page) => page.html.includes('<'))
}

function normalizeProtoKit(raw: unknown): ProtoKit | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const row = raw as Partial<ProtoKit>
  const siteMap = Array.isArray(row.siteMap)
    ? row.siteMap
        .map((item) => {
          const p = (item || {}) as Partial<ProtoKitPage>
          const name = String(p.name || '').trim()
          const file = String(p.file || '').trim()
          if (!name || !file) return null
          return { name, file, navFile: String(p.navFile || '').trim() || file, purpose: String(p.purpose || '').trim() }
        })
        .filter((p): p is ProtoKitPage => Boolean(p))
    : []
  if (!siteMap.length || typeof row.css !== 'string' || !row.css.trim()) return undefined
  if (typeof row.header !== 'string' || !row.header.includes('<header') || typeof row.footer !== 'string' || !row.footer.includes('<footer')) return undefined
  const drafts = row.drafts && typeof row.drafts === 'object' ? row.drafts : {}
  return {
    siteMap,
    css: row.css,
    header: row.header,
    footer: row.footer,
    samples: typeof row.samples === 'string' ? row.samples : '',
    classes: Array.isArray(row.classes) ? row.classes.map((c) => String(c || '').trim()).filter(Boolean) : [],
    drafts: Object.fromEntries(Object.entries(drafts).map(([k, v]) => [k, String(v || '')]).filter(([, v]) => v))
  }
}

function protoKitPath(id: string): string {
  return path.join(sitesRoot(), id, 'proto-kit.json')
}

export function readProtoKit(): ProtoKit | null {
  const file = load()
  if (file.protoKit) return file.protoKit
  const text = readVaultText(protoKitPath(requireSite()))
  if (!text) return null
  try {
    const kit = normalizeProtoKit(JSON.parse(text) as ProtoKit)
    if (!kit) return null
    file.protoKit = kit
    return kit
  } catch {
    return null
  }
}

export function writeProtoKit(kit: ProtoKit): ProtoKit {
  const file = load()
  const next = normalizeProtoKit(kit)
  if (!next) return kit
  file.protoKit = next
  writeVaultText(protoKitPath(requireSite()), JSON.stringify(next))
  save(file)
  return next
}

export function clearProtoKit(): void {
  const file = load()
  delete file.protoKit
  try {
    fs.rmSync(protoKitPath(requireSite()), { force: true })
  } catch {
    /* 样板文件已经不在 */
  }
  save(file)
}

export function writePrototypePages(pages: PrototypePageRecord[]): PrototypePageRecord[] {
  const file = load()
  const rows = pages
    .filter((row) => row.name && row.html.includes('<'))
    .map((row) => ({ ...row, html: fillItems(row.html) }))
  file.prototypePages = normalizePageLinks(rows, file.prototypePages || [])
  save(file)
  return file.prototypePages
}

export type ProtoImagePrompt = { id: string; prompt: string; cutout?: boolean }

export function readProtoImages(): ProtoImagePrompt[] {
  return load().protoImages || []
}

/** 原型阶段只记下图片描述，确认原型后统一生图时再用 */
export function rememberProtoImages(rows: ProtoImagePrompt[]): void {
  const fresh = rows.filter((row) => row.id && row.prompt)
  if (!fresh.length) return
  const file = load()
  const map = new Map((file.protoImages || []).map((row) => [row.id, row]))
  for (const row of fresh) map.set(row.id, { id: row.id, prompt: row.prompt, ...(row.cutout ? { cutout: true } : {}) })
  file.protoImages = [...map.values()]
  save(file)
}

export function upsertPrototypePage(name: string, html: string): PrototypePageRecord[] {
  const trimmed = html.trim()
  if (!name || !trimmed.includes('<')) return readPrototypePages()
  const pages = readPrototypePages()
  const row: PrototypePageRecord = { name, html: trimmed }
  const index = pages.findIndex((item) => item.name === name)
  if (index >= 0) pages[index] = row
  else pages.push(row)
  const saved = writePrototypePages(pages)
  const home = saved.find((item) => item.name === '首页')
  if (home?.html) writePrototypeHtml(home.html)
  return saved
}

export function readMessages(phase: BuildChatPhase): ChatMsg[] {
  return load().messages[phase]
}

function fileToDataUrl(filePath: string): string {
  const buf = readVaultBuffer(filePath)
  if (!buf) return ''
  const ext = path.extname(filePath).toLowerCase()
  const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png'
  return `data:${mime};base64,${buf.toString('base64')}`
}

export function messagesForUi(phase: BuildChatPhase): ChatMsg[] {
  const dir = path.join(sitesRoot(), requireSite(), 'images')
  return readMessages(phase).map(({ reasoning: _reasoning, ...message }) => ({
    ...message,
    images: message.images?.map((image) => {
      if (image.src || !image.file) return image
      const full = path.join(dir, path.basename(image.file))
      if (!fs.existsSync(full)) return image
      return { ...image, src: fileToDataUrl(full) }
    })
  }))
}

export function readPanel(): NeedPanelState {
  return load().panel
}

export function writePanel(panel: NeedPanelState): NeedPanelState {
  const file = load()
  // 右侧只回传它认识的字段；程序自己记的（purpose、heroStyle、settled、pending）从现有面板带过去
  const next = { ...file.panel, ...panel, columns: mergeAboutAndContact(panel.columns) }
  if (JSON.stringify(next) === JSON.stringify(file.panel)) return file.panel
  file.panel = next
  save(file)
  return file.panel
}

export function updatePaletteSwatch(
  phase: BuildChatPhase,
  messageId: string,
  paletteId: string,
  label: string,
  color: string
): void {
  const hex = color.trim().match(/^#?([0-9a-fA-F]{6})$/)
  if (!hex || !messageId || !paletteId || !label) return
  const file = load()
  const message = file.messages[phase].find((item) => item.id === messageId)
  const palette = message?.palettes?.find((item) => item.id === paletteId)
  const swatch = palette?.colors.find((item) => item.label === label)
  if (!swatch || !palette) return
  swatch.color = `#${hex[1].toUpperCase()}`
  if (file.selectedPaletteId === paletteId) {
    file.panel.colors = palette.colors.map((item) => ({ label: item.label, color: item.color }))
  }
  save(file)
}

export function currentSelectedPaletteId(): string {
  return load().selectedPaletteId || ''
}

export function editSelectedSwatch(label: string, color: string): void {
  const hex = color.trim().match(/^#?([0-9a-fA-F]{6})$/)
  const name = label.trim()
  if (!hex || !name) return
  const next = `#${hex[1].toUpperCase()}`
  const file = load()
  const paletteId = file.selectedPaletteId || ''
  let palette: ChatPalette | undefined
  if (paletteId) {
    for (const phase of ['need', 'proto'] as const) {
      for (const message of file.messages[phase]) {
        const hit = message.palettes?.find((item) => item.id === paletteId)
        if (hit) palette = hit
      }
    }
  }
  const swatch = palette?.colors.find((item) => item.label === name)
  if (swatch) swatch.color = next
  if (palette) {
    file.panel.colors = palette.colors.map((item) => ({ label: item.label, color: item.color }))
  } else {
    const panelSwatch = file.panel.colors.find((item) => item.label === name)
    if (!panelSwatch) return
    panelSwatch.color = next
  }
  save(file)
}

export function rememberSelectedPalette(id: string): void {
  if (!id) return
  const file = load()
  file.selectedPaletteId = id
  save(file)
}

export function appendMessages(phase: BuildChatPhase, extra: ChatMsg[]): ChatMsg[] {
  const file = load()
  let current = file.messages[phase]
  const stamped = extra.map((item) => {
    const id = item.id || nextMessageId(current)
    const row = { ...item, id, palettes: withPaletteIds(id, item.palettes) }
    current = [...current, row]
    return row
  })
  // 需求对话正常走完就 30 多条，裁 40 会把品牌、用途那几条和已选配色裁掉
  file.messages[phase] = current.slice(phase === 'need' ? -200 : -40)
  save(file)
  return file.messages[phase]
}

export function mergePanel(patch: Partial<NeedPanelState>): NeedPanelState {
  const file = load()
  const next = { ...file.panel }
  if (patch.brand) next.brand = patch.brand
  if (patch.industry) next.industry = patch.industry
  if (patch.styleId) next.styleId = patch.styleId
  if (patch.slogan) next.slogan = patch.slogan
  if (patch.audience) next.audience = patch.audience
  if (patch.reference) next.reference = patch.reference
  if (typeof patch.phone === 'string' && patch.phone.trim()) next.phone = patch.phone.trim()
  if (typeof patch.address === 'string' && patch.address.trim()) next.address = patch.address.trim()
  if (typeof patch.hours === 'string' && patch.hours.trim()) next.hours = patch.hours.trim()
  if (typeof patch.email === 'string' && patch.email.trim()) next.email = patch.email.trim()
  if (typeof patch.icp === 'string' && patch.icp.trim()) next.icp = patch.icp.trim()
  if (typeof patch.logo === 'string' && patch.logo.trim()) next.logo = patch.logo.trim()
  if (typeof patch.notes === 'string' && patch.notes.trim()) {
    const bit = patch.notes.trim()
    if (bit.startsWith('已改动')) next.protoChanges = appendChangeLine(next.protoChanges, bit)
    else if (/^待补[:：]/.test(bit)) {
      // 「待补：……」整句替换，不再和旧的那句叠成互相矛盾的两行
      const kept = (next.notes || '').split('\n').filter((line) => line.trim() && !/^待补[:：]/.test(line.trim()))
      next.notes = [...kept, bit].join('\n')
    } else {
      const prev = (next.notes || '').trim()
      next.notes = !prev || prev.includes(bit) ? prev || bit : `${prev}\n${bit}`
    }
  }
  if (typeof patch.protoChanges === 'string' && patch.protoChanges.trim()) {
    next.protoChanges = appendChangeLine(next.protoChanges, patch.protoChanges)
  }
  if (typeof patch.devChanges === 'string' && patch.devChanges.trim()) {
    next.devChanges = appendChangeLine(next.devChanges, patch.devChanges)
  }
  if (patch.must?.length || patch.mustNot?.length) Object.assign(next, mergeWishes(next, patch))
  if (patch.columns?.length) next.columns = mergeAboutAndContact(patch.columns)
  if (patch.colors?.length) {
    next.colors = patch.colors
      .map((item) => ({ label: String(item?.label || '').trim(), color: hexColor(item?.color) }))
      .filter((item) => item.label && item.color)
  }
  if (patch.pages?.length) {
    // 模型只交改动的那几页，其余按名字保留；栏目被删掉的页一起去掉
    const merged = mergeSpecPages(next.pages, patch.pages.filter(isPanelPage))
    const names = columnNamesOf(next.columns)
    next.pages = merged.filter((page) => names.includes(page.name) || page.name === '搜索结果' || !patch.columns?.length)
  }
  if (typeof patch.purpose === 'string' && patch.purpose.trim()) next.purpose = patch.purpose.trim()
  if (patch.heroStyle) next.heroStyle = normalizeHeroStyle(patch.heroStyle)
  if (patch.settled) next.settled = { ...next.settled, ...normalizeSettled(patch.settled) }
  if (patch.pending !== undefined) next.pending = normalizePending(patch.pending)
  file.panel = next
  save(file)
  return next
}

export function matchIndustry(spoken: string): string {
  return matchIndustryName(spoken)
}

export function columnNamesOf(columns: PanelColumn[]): string[] {
  return (columns || []).flatMap((item) => [item.name.trim(), ...columnNamesOf(item.children || [])]).filter(Boolean)
}

function wishList(value: unknown): string[] {
  return Array.isArray(value) ? value.map((row) => String(row ?? '').trim()).filter(Boolean).slice(0, 40) : []
}

export function wishKey(text: string): string {
  return text
    .replace(/[\s，。、,.;；：:“”"'！!？?（）()「」]/g, '')
    .replace(/^(不需要|不要|需要|别|要)/, '')
    .toLowerCase()
}

/** 用户明确要的、不要的：同一样东西后说的为准，从另一边删掉 */
export function mergeWishes(
  prev: { must?: string[]; mustNot?: string[] },
  patch: { must?: string[]; mustNot?: string[] }
): { must: string[]; mustNot: string[] } {
  let must = [...(prev.must || [])]
  let mustNot = [...(prev.mustNot || [])]
  const add = (list: string[], item: string) => (list.some((row) => wishKey(row) === wishKey(item)) ? list : [...list, item])
  for (const item of wishList(patch.must)) {
    if (!wishKey(item)) continue
    mustNot = mustNot.filter((row) => wishKey(row) !== wishKey(item))
    must = add(must, item)
  }
  for (const item of wishList(patch.mustNot)) {
    if (!wishKey(item)) continue
    must = must.filter((row) => wishKey(row) !== wishKey(item))
    mustNot = add(mustNot, item)
  }
  return { must, mustNot }
}

/** 交给设计师的需求：只给当前这一版，不带旧快照 */
export function designerPanel(panel: NeedPanelState): Partial<NeedPanelState> {
  const rest: Partial<NeedPanelState> = { ...panel }
  delete rest.confirmedSpec
  delete rest.needBaseline
  delete rest.protoSpec
  delete rest.devSpec
  delete rest.devChanges
  delete rest.scaffold
  if (rest.logo) rest.logo = '用户已提供 Logo 图片：品牌位写 <img src="{{logo}}" alt="品牌名">，程序会填真图；有图就不再另写品牌名文字；{{logo}} 不进 images[]。尺寸、底色、放不放页脚由你按设计判断'
  return rest
}

export function wishBlock(panel: { must?: string[]; mustNot?: string[] }): string {
  const must = panel.must || []
  const not = panel.mustNot || []
  if (!must.length && !not.length) return ''
  return [
    '用户明确提的要求（必须照做，交稿后程序会逐条检查）：',
    must.length ? `要（必须画进相关的页面）：${must.join('；')}` : '',
    formWishes(must).length ? `其中「${formWishes(must).join('」「')}」要画成真的表单：有输入框（比如姓名、电话、内容）和提交按钮，只放一个按钮或链接不算` : '',
    not.length ? `不要（任何页面都不许出现，也不许另编一个来代替）：${not.join('；')}` : ''
  ]
    .filter(Boolean)
    .join('\n')
}
