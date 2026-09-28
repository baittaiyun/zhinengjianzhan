import type { ChatMsg } from '../agent/buildSession'

export type ApiMessage = { role: 'system' | 'user' | 'assistant'; content: string; reasoning_content?: string }

const MODEL_CHAT_TIMEOUT_MS = 120_000

export async function modelFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(MODEL_CHAT_TIMEOUT_MS) })
  } catch (error: unknown) {
    const name = error instanceof Error ? error.name : ''
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new Error('模型响应超时（约 2 分钟），请稍后再试。')
    }
    throw error
  }
}

export function chatBody(
  url: string,
  model: string,
  messages: ApiMessage[],
  options?: { maxTokens?: number; maxCompletionTokens?: number; think?: boolean }
): Record<string, unknown> {
  const body: Record<string, unknown> = { model, messages }
  const volces = url.includes('volces.com')
  if (options?.maxCompletionTokens && volces) {
    body.max_completion_tokens = options.maxCompletionTokens
  } else if (options?.maxTokens) {
    body.max_tokens = options.maxTokens
  }
  const think = options?.think === true
  if (url.includes('api.deepseek.com')) {
    body.thinking = { type: think ? 'enabled' : 'disabled' }
    if (think) body.reasoning_effort = 'high'
  } else if (think && url.includes('dashscope.aliyuncs.com')) {
    body.enable_thinking = true
  } else if (url.includes('volces.com')) {
    body.thinking = { type: think ? 'enabled' : 'disabled' }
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
