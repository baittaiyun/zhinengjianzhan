import fs from 'fs'
import { accountFile } from '../auth/userScope'
import { readVaultText, writeVaultText } from '../auth/VaultService'
import { afterPlatformCall } from '../model/ModelConfigService'

export type UsageSlot = 'need' | 'design' | 'code' | 'image'

type TextSlot = Exclude<UsageSlot, 'image'>

type DayRow = {
  tokens: Partial<Record<UsageSlot, number>>
  input?: Partial<Record<TextSlot, number>>
  output?: Partial<Record<TextSlot, number>>
  cached?: Partial<Record<TextSlot, number>>
  calls: number
  images: number
  sitesOnline?: number
  sitesLocal?: number
  serversOnline?: number
}

type Ledger = { days: Record<string, DayRow> }

const KEEP_DAYS = 400

function ledgerPath(): string {
  return accountFile('usage.json')
}

export function dayKey(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 读不出来时抛错，不能当成空账本再写回去，否则会把旧账冲掉 */
function load(): Ledger {
  const file = ledgerPath()
  if (!fs.existsSync(file)) return { days: {} }
  const text = readVaultText(file)
  if (!text?.trim()) throw new Error('用量账本打不开（没登录或文件是空的），先不写')
  const raw = JSON.parse(text) as Partial<Ledger>
  return { days: raw.days && typeof raw.days === 'object' ? raw.days : {} }
}

function loadOrEmpty(): Ledger {
  try {
    return load()
  } catch {
    return { days: {} }
  }
}

/** 账号目录里的文件登录时会被整体加密，账本也走加密读写。先写临时文件再改名，不会读到写了一半的文件 */
function save(ledger: Ledger): void {
  const keys = Object.keys(ledger.days).sort()
  for (const key of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete ledger.days[key]
  const file = ledgerPath()
  const tmp = `${file}.${process.pid}.tmp`
  writeVaultText(tmp, JSON.stringify(ledger))
  fs.renameSync(tmp, file)
}

function today(ledger: Ledger): DayRow {
  const key = dayKey()
  ledger.days[key] ||= { tokens: {}, calls: 0, images: 0 }
  return ledger.days[key]
}

type UsageParts = { total: number; input: number; output: number; cached: number }

/** 各家返回的用量字段不一样：OpenAI 兼容是 prompt/completion，DeepSeek 另给缓存命中，有的用 input/output */
function partsOf(body: unknown): UsageParts {
  const usage = (body as { usage?: Record<string, unknown> } | null)?.usage
  if (!usage || typeof usage !== 'object') return { total: 0, input: 0, output: 0, cached: 0 }
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
  const sub = (key: string) => (usage[key] && typeof usage[key] === 'object' ? (usage[key] as Record<string, unknown>) : {})
  const input = num(usage.prompt_tokens) || num(usage.input_tokens)
  const output = num(usage.completion_tokens) || num(usage.output_tokens)
  const cached =
    num(usage.prompt_cache_hit_tokens) ||
    num(sub('prompt_tokens_details').cached_tokens) ||
    num(sub('input_tokens_details').cached_tokens)
  return { total: num(usage.total_tokens) || input + output, input, output, cached }
}

/** 记一次文字模型调用：按用途记，模型商返回多少 Token 就记多少 */
export function noteUsage(slot: TextSlot, body: unknown): void {
  try {
    const ledger = load()
    const row = today(ledger)
    const parts = partsOf(body)
    row.calls += 1
    row.tokens[slot] = (row.tokens[slot] || 0) + parts.total
    for (const key of ['input', 'output', 'cached'] as const) {
      const box = (row[key] ||= {})
      box[slot] = (box[slot] || 0) + parts[key]
    }
    save(ledger)
  } catch (error) {
    console.warn('[usage] 记用量失败', error instanceof Error ? error.message : String(error))
  }
}

/** 记一次出图成功 */
export function noteImage(): void {
  try {
    const ledger = load()
    const row = today(ledger)
    row.calls += 1
    row.images += 1
    save(ledger)
  } catch (error) {
    console.warn('[usage] 记生图失败', error instanceof Error ? error.message : String(error))
  }
}

/** 每天记一次站点和服务器的数，看板的历史曲线用 */
export function noteDaily(sitesOnline: number, sitesLocal: number, serversOnline: number): void {
  try {
    const ledger = load()
    const row = today(ledger)
    if (row.sitesOnline === sitesOnline && row.sitesLocal === sitesLocal && row.serversOnline === serversOnline) return
    Object.assign(row, { sitesOnline, sitesLocal, serversOnline })
    save(ledger)
  } catch (error) {
    console.warn('[usage] 记每日数失败', error instanceof Error ? error.message : String(error))
  }
}

export type UsageDetail = { input: number; output: number; cached: number }

export type UsageSummary = {
  month: Record<UsageSlot, number>
  monthDetail: Record<TextSlot, UsageDetail>
  callsToday: number
  daily: {
    need: number[]
    design: number[]
    code: number[]
    image: number[]
    total: number[]
    calls: number[]
    sitesOnline: number[]
    sitesLocal: number[]
    serversOnline: number[]
  }
}

export function usageSummary(days: number): UsageSummary {
  const ledger = loadOrEmpty()
  const now = new Date()
  const monthPrefix = dayKey(now).slice(0, 8)
  const month: Record<UsageSlot, number> = { need: 0, design: 0, code: 0, image: 0 }
  const zero = (): UsageDetail => ({ input: 0, output: 0, cached: 0 })
  const monthDetail: Record<TextSlot, UsageDetail> = { need: zero(), design: zero(), code: zero() }
  for (const [key, row] of Object.entries(ledger.days)) {
    if (!key.startsWith(monthPrefix)) continue
    month.need += row.tokens.need || 0
    month.design += row.tokens.design || 0
    month.code += row.tokens.code || 0
    month.image += row.images || 0
    for (const slot of ['need', 'design', 'code'] as const) {
      for (const key of ['input', 'output', 'cached'] as const) monthDetail[slot][key] += row[key]?.[slot] || 0
    }
  }
  const daily: UsageSummary['daily'] = {
    need: [], design: [], code: [], image: [], total: [], calls: [], sitesOnline: [], sitesLocal: [], serversOnline: []
  }
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = new Date(now)
    date.setDate(date.getDate() - i)
    const row = ledger.days[dayKey(date)]
    const need = row?.tokens.need || 0
    const design = row?.tokens.design || 0
    const code = row?.tokens.code || 0
    daily.need.push(need)
    daily.design.push(design)
    daily.code.push(code)
    daily.image.push(row?.images || 0)
    daily.total.push(need + design + code)
    daily.calls.push(row?.calls || 0)
    daily.sitesOnline.push(row?.sitesOnline || 0)
    daily.sitesLocal.push(row?.sitesLocal || 0)
    daily.serversOnline.push(row?.serversOnline || 0)
  }
  return { month, monthDetail, callsToday: ledger.days[dayKey(now)]?.calls || 0, daily }
}

/** 读模型返回的 JSON，顺手按用途记一笔用量 */
export async function usageJson(res: Response, slot: TextSlot): Promise<unknown> {
  const body: unknown = await res.json().catch(() => ({}))
  noteUsage(slot, body)
  afterPlatformCall(res.url, res.status)
  return body
}
