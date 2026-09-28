import fs from 'fs'
import path from 'path'
import { app } from 'electron'
import { INDUSTRY_GROUPS } from '../../../src/components/build/industry-catalog'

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
}

export type BuildChatPhase = 'need' | 'proto'
export type BuildPhase = 'need' | 'proto' | 'dev' | 'deploy'

export type PrototypePageRecord = { name: string; html: string }

type SessionFile = {
  messages: Record<BuildChatPhase, ChatMsg[]>
  panel: NeedPanelState
  phase: BuildPhase
  selectedPaletteId?: string
  prototypeHtml?: string
  prototypePages?: PrototypePageRecord[]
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
    devSpec: null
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

function sitesRoot(): string {
  return path.join(app.getPath('userData'), 'sites')
}

function sessionPath(id: string): string {
  return path.join(sitesRoot(), id, 'session.json')
}

function legacyPath(): string {
  return path.join(app.getPath('userData'), 'build-session.json')
}

function emptySession(): SessionFile {
  return { messages: { need: [], proto: [] }, panel: emptyPanel(), phase: 'need' }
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
  const changed = need.changed || proto.changed
  return {
    changed,
    file: changed ? { ...file, messages: { need: need.messages, proto: proto.messages } } : file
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
    pages: Array.isArray(raw?.panel?.pages) ? raw.panel.pages.filter(isPanelPage) : []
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
      proto: Array.isArray(raw?.messages?.proto) ? raw.messages.proto : []
    },
    panel,
    phase: phase === 'proto' || phase === 'dev' || phase === 'deploy' ? phase : 'need',
    selectedPaletteId: raw?.selectedPaletteId || '',
    prototypeHtml: typeof raw?.prototypeHtml === 'string' ? raw.prototypeHtml : '',
    prototypePages: Array.isArray(raw?.prototypePages)
      ? raw.prototypePages
          .filter((row) => row && typeof row === 'object' && String((row as PrototypePageRecord).name || '').trim())
          .map((row) => ({
            name: String((row as PrototypePageRecord).name).trim(),
            html: String((row as PrototypePageRecord).html || '')
          }))
          .filter((row) => row.html.includes('<'))
      : []
  }
}

function readSessionFile(id: string): SessionFile {
  try {
    const file = stampSession(normalize(JSON.parse(fs.readFileSync(sessionPath(id), 'utf-8')) as Partial<SessionFile>))
    if (file.changed) writeSessionFile(id, file.file)
    return file.file
  } catch {
    return emptySession()
  }
}

function writeSessionFile(id: string, file: SessionFile): void {
  const dir = path.dirname(sessionPath(id))
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(sessionPath(id), JSON.stringify(file, null, 2), 'utf-8')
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
  const legacy = legacyPath()
  let session = emptySession()
  if (fs.existsSync(legacy)) {
    try {
      session = normalize(JSON.parse(fs.readFileSync(legacy, 'utf-8')) as Partial<SessionFile>)
      fs.renameSync(legacy, `${legacy}.bak`)
    } catch {
      session = emptySession()
    }
  }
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
  fs.writeFileSync(path.join(dir, file), bytes)
  return file
}

export function getSessionPhase(): BuildPhase {
  return load().phase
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
  file.prototypePages = pages.filter((row) => row.name && row.html.includes('<'))
  save(file)
  return file.prototypePages
}

export function upsertPrototypePage(name: string, html: string): PrototypePageRecord[] {
  const trimmed = html.trim()
  if (!name || !trimmed.includes('<')) return readPrototypePages()
  const pages = readPrototypePages()
  const row: PrototypePageRecord = { name, html: trimmed }
  const index = pages.findIndex((item) => item.name === name)
  if (index >= 0) pages[index] = row
  else pages.push(row)
  writePrototypePages(pages)
  const home = pages.find((item) => item.name === '首页')
  if (home?.html) writePrototypeHtml(home.html)
  return pages
}

export function readMessages(phase: BuildChatPhase): ChatMsg[] {
  return load().messages[phase]
}

function fileToDataUrl(filePath: string): string {
  const buf = fs.readFileSync(filePath)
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
