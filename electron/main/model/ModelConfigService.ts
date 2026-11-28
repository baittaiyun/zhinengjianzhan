import { safeStorage } from 'electron'
import { accountDir, accountFile } from '../auth/userScope'
import { readVaultText, writeVaultText } from '../auth/VaultService'
import { deskLink } from '../auth/AuthService'
import { getMainWindow } from '../win'

export type ChatProviderId = 'deepseek' | 'qwen' | 'doubao' | 'zhipu' | 'kimi' | 'minimax' | 'siliconflow'
export type ImageProviderId = 'seedream' | 'jimeng' | 'qwen-image' | 'siliconflow-image'
export type ModelSlotId = 'need' | 'design' | 'code' | 'image'

export type ChatProvider = {
  id: ChatProviderId
  label: string
  chatUrl: string
  models: string[]
}

export const CHAT_PROVIDERS: ChatProvider[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    chatUrl: 'https://api.deepseek.com/chat/completions',
    models: ['deepseek-flash', 'deepseek-v4-pro']
  },
  {
    id: 'qwen',
    label: '通义千问',
    chatUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    models: ['qwen3.8-max', 'qwen3.8-flash', 'qwen3.7-plus']
  },
  {
    id: 'doubao',
    label: '豆包',
    chatUrl: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
    models: ['doubao-seed-2-1-pro-260628', 'doubao-seed-2-1-turbo-260628', 'doubao-seed-2-0-code-preview-260215']
  },
  {
    id: 'zhipu',
    label: '智谱',
    chatUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    models: ['glm-5.2', 'glm-5.3-flash']
  },
  {
    id: 'kimi',
    label: 'Kimi',
    chatUrl: 'https://api.moonshot.cn/v1/chat/completions',
    models: ['kimi-k2.7-code', 'kimi-k2.6', 'kimi-k2.5']
  },
  {
    id: 'minimax',
    label: 'MiniMax',
    chatUrl: 'https://api.minimaxi.com/v1/chat/completions',
    models: ['MiniMax-M3', 'MiniMax-M2.7']
  },
  {
    id: 'siliconflow',
    label: '硅基流动',
    chatUrl: 'https://api.siliconflow.cn/v1/chat/completions',
    models: ['deepseek-ai/DeepSeek-V4-Flash', 'Pro/zai-org/GLM-5.1', 'Pro/moonshotai/Kimi-K2.6', 'Qwen/Qwen3.8-27B']
  }
]

export type ModelSlotPublic = {
  id: ModelSlotId
  provider: string
  model: string
  hasKey: boolean
}

type SlotFile = {
  provider: string
  model: string
  keyEnc: string
}

type ConfigFile = Record<ModelSlotId, SlotFile>

const DEFAULTS: ConfigFile = {
  need: { provider: 'deepseek', model: 'deepseek-flash', keyEnc: '' },
  design: { provider: 'qwen', model: 'qwen3.8-max', keyEnc: '' },
  code: { provider: 'kimi', model: 'kimi-k2.7-code', keyEnc: '' },
  image: { provider: 'seedream', model: 'doubao-seedream-5-0-pro-260628', keyEnc: '' }
}

const SLOT_ORDER: ModelSlotId[] = ['need', 'design', 'code', 'image']

const SLOT_LABEL: Record<'need' | 'design' | 'code', string> = {
  need: '需求经理',
  design: '前端设计',
  code: '程序员'
}

function storePath(): string {
  return accountFile('model-config.json')
}

function takeSlot(saved: SlotFile | undefined, fallback: SlotFile): SlotFile {
  if (!saved) return { ...fallback }
  return {
    provider: String(saved.provider || fallback.provider),
    model: String(saved.model || fallback.model),
    keyEnc: String(saved.keyEnc || '')
  }
}

function isPair(row: SlotFile, provider: string, model: string): boolean {
  return row.provider === provider && row.model === model
}

/** 只改还停在已停用型号上的格子。已经存过 Key 的格子不动，避免把用户选好的提供商和密钥清掉。 */
function moveIf(row: SlotFile, hits: Array<[string, string]>, next: SlotFile): SlotFile {
  if (!hits.some(([provider, model]) => isPair(row, provider, model))) return row
  if (row.keyEnc) return row
  return { provider: next.provider, model: next.model, keyEnc: row.keyEnc }
}

function load(): ConfigFile {
  let file: ConfigFile
  try {
    const text = readVaultText(storePath())
    if (!text) {
      return {
        need: { ...DEFAULTS.need },
        design: { ...DEFAULTS.design },
        code: { ...DEFAULTS.code },
        image: { ...DEFAULTS.image }
      }
    }
    const raw = JSON.parse(text) as Partial<ConfigFile>
    file = {
      need: takeSlot(raw.need, DEFAULTS.need),
      design: takeSlot(raw.design, DEFAULTS.design),
      code: takeSlot(raw.code, DEFAULTS.code),
      image: takeSlot(raw.image, DEFAULTS.image)
    }
  } catch {
    return {
      need: { ...DEFAULTS.need },
      design: { ...DEFAULTS.design },
      code: { ...DEFAULTS.code },
      image: { ...DEFAULTS.image }
    }
  }
  const next: ConfigFile = {
    need: moveIf(file.need, [['deepseek', 'deepseek-chat'], ['deepseek', 'deepseek-reasoner']], DEFAULTS.need),
    design: moveIf(file.design, [['deepseek', 'deepseek-chat']], DEFAULTS.design),
    code: moveIf(
      file.code,
      [
        ['deepseek', 'deepseek-chat'],
        ['deepseek', 'deepseek-reasoner']
      ],
      DEFAULTS.code
    ),
    image: moveIf(
      file.image,
      [
        ['seedream', 'seedream-4.5'],
        ['seedream', 'doubao-seedream-4-5-251128'],
        ['jimeng', 'jimeng']
      ],
      DEFAULTS.image
    )
  }
  if (JSON.stringify(next) !== JSON.stringify(file)) save(next)
  return next
}

function save(file: ConfigFile): void {
  accountDir()
  writeVaultText(storePath(), JSON.stringify(file, null, 2))
}

function encryptKey(key: string): string {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('当前系统无法加密保存 API Key，请以正常方式启动应用后再试')
  }
  return safeStorage.encryptString(key).toString('base64')
}

function decryptKey(enc: string): string {
  if (!enc) return ''
  return safeStorage.decryptString(Buffer.from(enc, 'base64'))
}

function toPublic(id: ModelSlotId, row: SlotFile): ModelSlotPublic {
  return { id, provider: row.provider, model: row.model, hasKey: Boolean(row.keyEnc) }
}

type SupplyPick = { provider: string; model: string }

function pickPath(): string {
  return accountFile('model-platform.json')
}

function loadPicks(): Partial<Record<ModelSlotId, SupplyPick>> {
  try {
    const text = readVaultText(pickPath())
    return text ? (JSON.parse(text) as Partial<Record<ModelSlotId, SupplyPick>>) : {}
  } catch {
    return {}
  }
}

/** 平台供应：客户选过、而且服务商还开放的模型；否则用服务商排第一的 */
function platformPick(slot: ModelSlotId): SupplyPick | undefined {
  const list = supply.choices?.[slot] || []
  const saved = loadPicks()[slot]
  const hit = saved ? list.find((item) => item.provider === saved.provider && item.model === saved.model) : undefined
  return hit || list[0] || supply.slots[slot]
}

export function listModelSlots(): ModelSlotPublic[] {
  if (supply.mode === 'platform') {
    return SLOT_ORDER.map((id) => {
      const pick = platformPick(id)
      return { id, provider: pick?.provider || '', model: pick?.model || '', hasKey: true }
    })
  }
  const file = load()
  return SLOT_ORDER.map((id) => toPublic(id, file[id]))
}

export function saveModelSlot(input: {
  id: ModelSlotId
  provider: string
  model: string
  apiKey?: string
}): ModelSlotPublic {
  if (supply.mode === 'platform') {
    const provider = String(input.provider || '').trim()
    const model = String(input.model || '').trim()
    if (!(supply.choices?.[input.id] || []).some((item) => item.provider === provider && item.model === model)) {
      throw new Error('服务商没有开放这个模型，请刷新后重新选择')
    }
    const picks = loadPicks()
    picks[input.id] = { provider, model }
    accountDir()
    writeVaultText(pickPath(), JSON.stringify(picks, null, 2))
    return { id: input.id, provider, model, hasKey: true }
  }
  const file = load()
  const prev = file[input.id]
  const next: SlotFile = {
    provider: String(input.provider || prev.provider).trim(),
    model: String(input.model || prev.model).trim(),
    keyEnc: prev.keyEnc
  }
  const key = String(input.apiKey || '').trim()
  if (key) next.keyEnc = encryptKey(key)
  file[input.id] = next
  save(file)
  return toPublic(input.id, next)
}

export type ModelSupply = {
  mode: 'byok' | 'platform'
  unit: 'money' | 'token'
  tokenPerYuan: number
  balance: string
  balanceToken: number
  month: string
  packs: { id: number; name: string; price: string; credit: string }[]
  slots: Partial<Record<ModelSlotId, { provider: string; model: string }>>
  choices?: Partial<Record<ModelSlotId, { provider: string; model: string; name: string }[]>>
}

const BYOK: ModelSupply = { mode: 'byok', unit: 'money', tokenPerYuan: 0, balance: '0.00', balanceToken: 0, month: '0.00', packs: [], slots: {} }
let supply: ModelSupply = BYOK

async function deskCall(path: string, body: Record<string, string> | null): Promise<Record<string, unknown>> {
  const link = deskLink()
  if (!link) throw new Error('请先登录')
  const res = await fetch(link.api + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Jz-Token': link.token },
    body: body ? new URLSearchParams(body).toString() : undefined,
    signal: AbortSignal.timeout(20_000)
  })
  const json = (await res.json().catch(() => ({}))) as { code?: number; msg?: string; data?: Record<string, unknown> }
  if (Number(json.code) !== 1) throw new Error(json.msg || `服务商接口返回 ${res.status}`)
  return json.data || {}
}

/** 问所属服务商：平台供应还是客户自带 Key。没登录、没开通都按自带 Key。 */
export async function refreshSupply(): Promise<ModelSupply> {
  if (!deskLink()) {
    supply = BYOK
    return supply
  }
  const data = await deskCall('/api/jz/ai/wallet', null)
  supply = data.mode === 'platform' ? { ...BYOK, ...(data as Partial<ModelSupply>), mode: 'platform' } : BYOK
  pushSupply(false)
  return supply
}

function pushSupply(blocked: boolean): void {
  const win = getMainWindow()
  if (win && !win.isDestroyed()) win.webContents.send('jz:model:supplyChanged', { supply, blocked })
}

let supplyTimer: ReturnType<typeof setTimeout> | null = null
let supplyBlocked = false

/** 平台供应：每次 AI 调用返回后重读余额，连着调用时合并成一次 */
export function afterPlatformCall(url: string, status: number): void {
  if (supply.mode !== 'platform' || !url.includes('/api/jz/ai/')) return
  if (status === 402) supplyBlocked = true
  if (supplyTimer) clearTimeout(supplyTimer)
  supplyTimer = setTimeout(() => {
    supplyTimer = null
    const blocked = supplyBlocked
    supplyBlocked = false
    void refreshSupply()
      .then(() => blocked && pushSupply(true))
      .catch(() => blocked && pushSupply(true))
  }, 800)
}

export function currentSupply(): ModelSupply {
  return supply
}

export function clearSupply(): void {
  supply = BYOK
}

export async function rechargeSupply(packId: number): Promise<Record<string, unknown>> {
  return deskCall('/api/jz/ai/recharge', { pack_id: String(packId) })
}

/** 平台供应：发到所属服务商，网址里带上官方域名，chatBody 照旧按域名补各家参数 */
function supplied(slot: ModelSlotId, path: string, officialUrl: (provider: string) => string | undefined) {
  const link = deskLink()
  if (!link) throw new Error('请先登录')
  const pick = platformPick(slot)
  const official = pick?.provider ? officialUrl(pick.provider) : undefined
  const label = slot === 'image' ? '图片设计师' : SLOT_LABEL[slot]
  if (!pick?.model || !official) throw new Error(`服务商还没配好${label}的模型`)
  const join = path.includes('?') ? '&' : '?'
  return {
    url: `${link.api}${path}${join}via=${new URL(official).host}&provider=${encodeURIComponent(pick.provider)}`,
    model: pick.model,
    apiKey: link.token,
    provider: pick.provider
  }
}

/** 本机模型配置里 DeepSeek 的密钥。平台代管密钥时这里拿不到。 */
export function readDeepSeekKey(): string {
  const file = load()
  for (const id of SLOT_ORDER) {
    if (file[id].provider !== 'deepseek') continue
    const key = decryptKey(file[id].keyEnc)
    if (key) return key
  }
  return ''
}

export function readChatCredential(slot: 'need' | 'design' | 'code'): { url: string; model: string; apiKey: string } {
  if (supply.mode === 'platform') {
    const got = supplied(slot, `/api/jz/ai/chat?slot=${slot}`, (id) => CHAT_PROVIDERS.find((item) => item.id === id)?.chatUrl)
    return { url: got.url, model: got.model, apiKey: got.apiKey }
  }
  const file = load()
  const row = file[slot]
  const provider = CHAT_PROVIDERS.find((item) => item.id === row.provider)
  const slotName = SLOT_LABEL[slot]
  if (!provider) throw new Error(`请先为${slotName}选择提供商`)
  const apiKey = decryptKey(row.keyEnc)
  if (!apiKey) throw new Error(`请先在模型配置里填写${slotName}的 API Key`)
  if (!row.model) throw new Error(`请先在模型配置里填写${slotName}的模型名称`)
  return { url: provider.chatUrl, model: row.model, apiKey }
}

const IMAGE_ENDPOINTS: Record<string, string> = {
  seedream: 'https://ark.cn-beijing.volces.com/api/v3/images/generations',
  jimeng: 'https://ark.cn-beijing.volces.com/api/v3/images/generations',
  'qwen-image': 'https://dashscope.aliyuncs.com/compatible-mode/v1/images/generations',
  'siliconflow-image': 'https://api.siliconflow.cn/v1/images/generations'
}

export function readImageCredential(): { url: string; model: string; apiKey: string; provider: string } {
  if (supply.mode === 'platform') return supplied('image', '/api/jz/ai/image', (id) => IMAGE_ENDPOINTS[id])
  const file = load()
  const row = file.image
  const url = IMAGE_ENDPOINTS[row.provider]
  if (!url) throw new Error('请先为图片设计师选择提供商')
  const apiKey = decryptKey(row.keyEnc)
  if (!apiKey) throw new Error('请先在模型配置里填写图片设计师的 API Key')
  if (!row.model) throw new Error('请先在模型配置里填写图片设计师的模型名称')
  return { url, model: row.model, apiKey, provider: row.provider }
}
