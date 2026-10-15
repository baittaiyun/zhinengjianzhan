import { safeStorage } from 'electron'
import { accountDir, accountFile } from '../auth/userScope'
import { readVaultText, writeVaultText } from '../auth/VaultService'

export type ChatProviderId = 'deepseek' | 'qwen' | 'doubao' | 'zhipu' | 'kimi' | 'minimax'
export type ImageProviderId = 'seedream' | 'jimeng' | 'qwen-image'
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

export function listModelSlots(): ModelSlotPublic[] {
  const file = load()
  return SLOT_ORDER.map((id) => toPublic(id, file[id]))
}

export function saveModelSlot(input: {
  id: ModelSlotId
  provider: string
  model: string
  apiKey?: string
}): ModelSlotPublic {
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

export function readChatCredential(slot: 'need' | 'design' | 'code'): { url: string; model: string; apiKey: string } {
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
  'qwen-image': 'https://dashscope.aliyuncs.com/compatible-mode/v1/images/generations'
}

export function readImageCredential(): { url: string; model: string; apiKey: string; provider: string } {
  const file = load()
  const row = file.image
  const url = IMAGE_ENDPOINTS[row.provider]
  if (!url) throw new Error('请先为图片设计师选择提供商')
  const apiKey = decryptKey(row.keyEnc)
  if (!apiKey) throw new Error('请先在模型配置里填写图片设计师的 API Key')
  if (!row.model) throw new Error('请先在模型配置里填写图片设计师的模型名称')
  return { url, model: row.model, apiKey, provider: row.provider }
}
