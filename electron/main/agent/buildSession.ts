import fs from 'fs'
import path from 'path'
import { accountDir, accountKey } from '../auth/userScope'
import { readVaultBuffer, readVaultText, writeVaultBuffer, writeVaultText } from '../auth/VaultService'
import { INDUSTRY_GROUPS } from '../../../src/components/build/industry-catalog'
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
  must: string[]
  mustNot: string[]
}

/** 微信客服：client 用户传了二维码，placeholder 用程序占位码，none 不要微信，'' 还没选 */
export type WechatMode = '' | 'client' | 'placeholder' | 'none'

export type BuildChatPhase = 'need' | 'proto' | 'dev'
export type BuildPhase = 'need' | 'proto' | 'dev' | 'deploy'
export type DevMode = 'talk' | 'build' | 'bug'

export type PrototypePageRecord = { name: string; html: string; file?: string }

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
  protoImages?: ProtoImagePrompt[]
  localSite?: LocalSiteRecord | null
  devProgress?: DevProgress
  devPlan?: DevPlan | null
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
    must: [],
    mustNot: []
  }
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
    must: wishList(raw?.panel?.must),
    mustNot: wishList(raw?.panel?.mustNot),
    wechatMode: ['client', 'placeholder', 'none'].includes(String(raw?.panel?.wechatMode)) ? (raw!.panel!.wechatMode as WechatMode) : ''
  }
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
          .filter((row) => row.html.includes('<'))
      : [],
    localSite: normalizeLocalSite(raw),
    devProgress: normalizeDevProgress(raw?.devProgress),
    devPlan: normalizeDevPlan(raw?.devPlan)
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

function readSessionFile(id: string): SessionFile {
  try {
    const text = readVaultText(sessionPath(id))
    if (!text) return emptySession()
    const file = stampSession(normalize(JSON.parse(text) as Partial<SessionFile>))
    if (file.changed) writeSessionFile(id, file.file)
    return file.file
  } catch {
    return emptySession()
  }
}

function writeSessionFile(id: string, file: SessionFile): void {
  const dir = path.dirname(sessionPath(id))
  fs.mkdirSync(dir, { recursive: true })
  writeVaultText(sessionPath(id), JSON.stringify(file, null, 2))
}

function requireSite(): string {
  if (!activeSiteId) throw new Error('还没有打开站点')
  return activeSiteId
}

function load(): SessionFile {
  return readSessionFile(requireSite())
}

function save(file: SessionFile): void {
  writeSessionFile(requireSite(), file)
}

export function peekSiteSession(id: string): SessionFile {
  return readSessionFile(id)
}

export function createSiteSession(id: string): SessionFile {
  const session = emptySession()
  writeSessionFile(id, session)
  activeSiteId = id
  return session
}

export function openSiteSession(id: string): SessionFile {
  const session = readSessionFile(id)
  if (!fs.existsSync(sessionPath(id))) writeSessionFile(id, session)
  activeSiteId = id
  return session
}

export function removeSiteSession(id: string): void {
  try {
    fs.rmSync(path.join(sitesRoot(), id), { recursive: true, force: true })
  } catch {
    // already gone
  }
  if (activeSiteId === id) activeSiteId = ''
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
  return load().prototypeHtml || ''
}

export function writePrototypeHtml(html: string): string {
  const file = load()
  file.prototypeHtml = html
  save(file)
  return file.prototypeHtml || ''
}

export function readPrototypePages(): PrototypePageRecord[] {
  return load().prototypePages || []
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

export type ProtoImagePrompt = { id: string; prompt: string }

export function readProtoImages(): ProtoImagePrompt[] {
  return load().protoImages || []
}

/** 原型阶段只记下图片描述，确认原型后统一生图时再用 */
export function rememberProtoImages(rows: ProtoImagePrompt[]): void {
  const fresh = rows.filter((row) => row.id && row.prompt)
  if (!fresh.length) return
  const file = load()
  const map = new Map((file.protoImages || []).map((row) => [row.id, row]))
  for (const row of fresh) map.set(row.id, { id: row.id, prompt: row.prompt })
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
  file.panel = { ...panel, columns: mergeAboutAndContact(panel.columns) }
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
  file.messages[phase] = current.slice(-40)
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
  if (typeof patch.notes === 'string' && patch.notes.trim()) {
    const bit = patch.notes.trim()
    if (bit.startsWith('已改动')) next.protoChanges = appendChangeLine(next.protoChanges, bit)
    else {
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
    next.colors = patch.colors.filter((item) => item && item.label && /^#[0-9a-fA-F]{6}$/.test(item.color))
  }
  if (patch.pages) next.pages = patch.pages.filter(isPanelPage)
  file.panel = next
  save(file)
  return next
}

const INDUSTRY_NAMES = INDUSTRY_GROUPS.flatMap((group) => group.items)

export function matchIndustry(spoken: string): string {
  const text = spoken.trim()
  if (!text) return ''
  if (INDUSTRY_NAMES.includes(text)) return text
  for (let len = text.length; len >= 2; len -= 1) {
    for (let i = 0; i <= text.length - len; i += 1) {
      const slice = text.slice(i, i + len)
      const hit = INDUSTRY_NAMES.find((name) => name.includes(slice))
      if (hit) return hit
    }
  }
  return text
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
