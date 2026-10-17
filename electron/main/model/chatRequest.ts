import type { ChatMsg } from '../agent/buildSession'

export type ApiToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } }

export type ApiMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  reasoning_content?: string
  tool_calls?: ApiToolCall[]
  tool_call_id?: string
}

const MODEL_CHAT_TIMEOUT_MS = 120_000

export async function modelFetch(url: string, init: RequestInit, timeoutMs = MODEL_CHAT_TIMEOUT_MS): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  } catch (error: unknown) {
    const name = error instanceof Error ? error.name : ''
    if (name === 'TimeoutError' || name === 'AbortError') {
      const minutes = Math.max(1, Math.round(timeoutMs / 60_000))
      throw new Error(`模型还没写完，已经等了 ${minutes} 分钟。`)
    }
    throw error
  }
}

/** 官方最大输出。K 按 1024。豆包 code-preview 官方没对上单独数字，不在表里。 */
const OFFICIAL_MAX_OUTPUT: Record<string, number> = {
  'deepseek-flash': 393_216,
  'deepseek-v4-pro': 393_216,
  'qwen3.8-max': 131_072,
  'qwen3.8-flash': 131_072,
  'qwen3.7-plus': 65_536,
  'doubao-seed-2-1-pro-260628': 262_144,
  'doubao-seed-2-1-turbo-260628': 262_144,
  'glm-5.2': 131_072,
  'glm-5.3-flash': 131_072,
  'kimi-k2.7-code': 262_144,
  'kimi-k2.6': 262_144,
  'kimi-k2.5': 262_144,
  'minimax-m3': 524_288,
  'minimax-m2.7': 204_800
}

export function officialMaxOutput(model: string): number | null {
  return OFFICIAL_MAX_OUTPUT[model.trim().toLowerCase()] ?? null
}

function usesCompletionTokens(url: string, tokens: number): boolean {
  if (url.includes('volces.com') || url.includes('minimaxi.com')) return true
  return url.includes('dashscope.aliyuncs.com') && tokens > 32_768
}

export function chatBody(
  url: string,
  model: string,
  messages: ApiMessage[],
  options?: { maxTokens?: number; maxCompletionTokens?: number; think?: boolean; cap?: 'official'; tools?: unknown[]; toolChoice?: 'auto' | 'required' }
): Record<string, unknown> {
  const body: Record<string, unknown> = { model, messages }
  if (options?.tools?.length) body.tools = options.tools
  const fallback = options?.maxCompletionTokens ?? options?.maxTokens
  const tokens = options?.cap === 'official' ? (officialMaxOutput(model) ?? fallback) : fallback
  if (tokens) {
    if (usesCompletionTokens(url, tokens)) body.max_completion_tokens = tokens
    else body.max_tokens = tokens
  }
  const think = options?.think === true
  // 思考模式不发 tool_choice，否则 DeepSeek 等会 400：Thinking mode does not support this tool_choice
  if (options?.toolChoice && !think) body.tool_choice = options.toolChoice
  if (url.includes('api.deepseek.com')) {
    body.thinking = { type: think ? 'enabled' : 'disabled' }
    if (think) body.reasoning_effort = 'high'
  } else if (think && url.includes('dashscope.aliyuncs.com')) {
    body.enable_thinking = true
  } else if (url.includes('volces.com')) {
    body.thinking = { type: think ? 'enabled' : 'disabled' }
  } else if (url.includes('api.siliconflow.cn')) {
    body.enable_thinking = think
  } else if (think && /moonshot\.(cn|ai)/.test(url)) {
    body.thinking = { type: 'enabled' }
  }
  return body
}

export function toApiMessages(history: ChatMsg[], fillMissingThink: boolean): ApiMessage[] {
  return history.map((item) => {
    const role = item.role === 'ai' ? ('assistant' as const) : ('user' as const)
    const body = item.docText ? `${item.text}\n\n【附件原文】\n${item.docText}` : item.text
    const msg: ApiMessage = { role, content: body }
    if (role === 'assistant' && (item.reasoning || item.think || fillMissingThink)) {
      msg.reasoning_content = item.reasoning || item.think || '已省略'
    }
    return msg
  })
}
