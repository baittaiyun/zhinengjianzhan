import fs from 'fs'
import { usageJson } from '../dashboard/usageLedger'
import path from 'path'
import { app } from 'electron'
import { readChatCredential } from '../model/ModelConfigService'
import { chatBody, modelFetch, type ApiMessage, type ApiToolCall } from '../model/chatRequest'

function listFiles(root: string, relDir: string, ext: string): string[] {
  const dir = path.join(root, relDir)
  if (!fs.existsSync(dir)) return []
  const out: string[] = []
  const walk = (current: string, prefix: string) => {
    for (const name of fs.readdirSync(current)) {
      const abs = path.join(current, name)
      const rel = prefix ? `${prefix}/${name}` : name
      if (fs.statSync(abs).isDirectory()) walk(abs, rel)
      else if (name.toLowerCase().endsWith(ext)) out.push(`${relDir}/${rel}`.replace(/\\/g, '/'))
    }
  }
  walk(dir, '')
  return out.sort()
}

function readFull(root: string, rel: string): string {
  const file = path.join(root, rel)
  if (!fs.existsSync(file)) return ''
  return fs.readFileSync(file, 'utf8')
}

/** 这一步要改的是磁盘上的全文。附不上全文的，只报路径，不给截断。 */
export function stepContext(root: string, front: boolean): string {
  const jz = listFiles(root, 'application/admin/controller/jz', '.php')
  const views = listFiles(root, 'application/index/view', '.html')
  const sql = listFiles(root, 'sql', '.sql')
  const named = [
    ...jz,
    ...sql,
    fs.existsSync(path.join(root, 'application/route.php')) ? 'application/route.php' : '',
    fs.existsSync(path.join(root, 'application/index/controller/Content.php')) ? 'application/index/controller/Content.php' : '',
    ...views
  ].filter(Boolean)
  const attach = front
    ? ['application/route.php', 'application/index/controller/Content.php', ...jz, ...views, ...sql]
    : [...jz, ...sql, 'application/route.php', 'application/index/controller/Content.php']
  const bodies: string[] = []
  let budget = 24000
  const seen = new Set<string>()
  for (const rel of attach) {
    if (seen.has(rel)) continue
    seen.add(rel)
    const text = readFull(root, rel)
    if (!text) continue
    if (text.length + 40 > budget) {
      bodies.push(`${rel}：磁盘上有，这次没有附全文，不要重写。`)
      continue
    }
    budget -= text.length
    bodies.push(`<<<FILE ${rel}\n${text.replace(/\s+$/, '')}\n<<<END`)
  }
  return [
    named.length ? `站点里已经有这些文件：\n${named.join('\n')}` : '站点里这一步还没有对应文件。',
    '这一轮还没新写的路径，不代表站点里没有文件。上面的清单以磁盘为准。',
    bodies.length
      ? `下面是站点里已有的全文。要改的就在全文上改完再交。站点里还没有的，直接交新文件。\n\n${bodies.join('\n\n')}`
      : '站点里还没有这一项的文件。直接交新文件的全文。'
  ].join('\n\n')
}

export type AskedFiles = { text: string; cutOff: boolean }
/** content 与思考内容分开给；要解析结构化结果的只看 content。 */
export type AskedReply = AskedFiles & { content: string; reasoning: string }

async function askModel(system: string, user: string, think: boolean, maxTokens: number): Promise<AskedReply> {
  const cred = readChatCredential('code')
  const once = async (useThink: boolean): Promise<AskedReply> => {
    const messages: ApiMessage[] = [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ]
    const res = await modelFetch(
      cred.url,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${cred.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(chatBody(cred.url, cred.model, messages, { think: useThink, cap: 'official', maxTokens }))
      },
      600_000
    )
    const body = (await usageJson(res, 'code')) as {
      error?: { message?: string }
      choices?: { finish_reason?: string; message?: { content?: string; reasoning_content?: string } }[]
    }
    if (!res.ok) throw new Error(body.error?.message || `程序员模型返回 ${res.status}`)
    const choice = body.choices?.[0]
    const content = choice?.message?.content?.trim() || ''
    const reasoning = choice?.message?.reasoning_content?.trim() || ''
    if (!content && !reasoning) throw new Error('程序员模型没有返回内容')
    return {
      text: [content, reasoning].filter(Boolean).join('\n\n'),
      content,
      reasoning,
      cutOff: choice?.finish_reason === 'length'
    }
  }
  try {
    return await once(think)
  } catch (error) {
    const text = error instanceof Error ? error.message : ''
    if (think && /thinking|reasoning_content|enable_thinking/i.test(text)) return once(false)
    throw error
  }
}

export async function askCode(system: string, user: string, think = true, maxTokens = 8000): Promise<string> {
  return (await askModel(system, user, think, maxTokens)).text
}

export async function askReply(system: string, user: string, think = true, maxTokens = 8000): Promise<AskedReply> {
  return askModel(system, user, think, maxTokens)
}

/** 开发停住时记下原因，不写进对话。 */
export function noteStop(line: string): void {
  try {
    const file = path.join(app.getPath('userData'), 'dev-stop.log')
    fs.appendFileSync(file, `${new Date().toISOString()} ${line.replace(/\s+/g, ' ').slice(0, 300)}\n`, 'utf8')
  } catch {
    /* 记不上也不影响开发 */
  }
}

/** 先思考再写。思考开着。cutOff 表示这次写到一半被截断。 */
export async function askFiles(system: string, user: string): Promise<AskedFiles> {
  return askModel(system, user, true, 8000)
}

export type DevTool = {
  name: string
  description: string
  parameters: Record<string, unknown>
  run: (args: Record<string, unknown>) => Promise<string> | string
}

export type ToolTurn = { text: string; cutOff: boolean; called: string[]; exhausted: boolean }

function toolSchema(tools: DevTool[]): unknown[] {
  return tools.map((tool) => ({
    type: 'function',
    function: { name: tool.name, description: tool.description, parameters: tool.parameters }
  }))
}

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const data = JSON.parse(raw) as unknown
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** 开发用工具看系统、文档和规范。模型交回工具调用就执行，再把结果给它。思考模式不发 tool_choice。 */
export async function askWithTools(system: string, user: string, tools: DevTool[], requireFirst = false): Promise<ToolTurn> {
  const cred = readChatCredential('code')
  const called: string[] = []
  const files: string[] = []
  const messages: ApiMessage[] = [
    { role: 'system', content: system },
    {
      role: 'user',
      content: requireFirst
        ? `${user}\n\n这一步必须先调用工具：look_system、look_official、look_spec。看完再写。`
        : user
    }
  ]
  let cutOff = false
  let think = true
  let nudged = false
  const maxSteps = 12
  for (let step = 0; step < maxSteps; step += 1) {
    if (step === maxSteps - 2 && called.length) {
      messages.push({
        role: 'user',
        content: '不要再调用工具，这一轮只交文件全文。用 <<<FILE 相对路径 开头，<<<END 结束。'
      })
    }
    const bodyJson = chatBody(cred.url, cred.model, messages, {
      think,
      cap: 'official',
      maxTokens: 8000,
      tools: toolSchema(tools),
      toolChoice: 'auto'
    })
    const res = await modelFetch(
      cred.url,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${cred.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyJson)
      },
      600_000
    )
    const body = (await usageJson(res, 'code')) as {
      error?: { message?: string }
      choices?: { finish_reason?: string; message?: { content?: string; reasoning_content?: string; tool_calls?: ApiToolCall[] } }[]
    }
    if (!res.ok) {
      const reason = body.error?.message || `程序员模型返回 ${res.status}`
      if (think && /thinking|tool_choice|reasoning_content|enable_thinking/i.test(reason)) {
        think = false
        step -= 1
        continue
      }
      throw new Error(reason)
    }
    const choice = body.choices?.[0]
    const message = choice?.message
    const content = message?.content?.trim() || ''
    const reasoning = message?.reasoning_content?.trim() || ''
    const toolCalls = message?.tool_calls || []
    cutOff = choice?.finish_reason === 'length'
    if (content.includes('<<<FILE')) files.push(content)
    if (!toolCalls.length) {
      if (requireFirst && !called.length) {
        messages.push({ role: 'assistant', content: content || '', reasoning_content: reasoning || '已看过' })
        messages.push({
          role: 'user',
          content: '还没有调用工具。先 look_system、look_official、look_spec，再按缺项 search_knowledge。看完再交文件。'
        })
        continue
      }
      if (!content && !reasoning && !files.length) throw new Error('程序员模型没有返回内容')
      // 资料看过、只回了话没交改动：同一轮追问一次，不算新的一轮
      if (!nudged && called.length && !files.length && !called.includes('patch_file') && step < maxSteps - 1) {
        nudged = true
        messages.push({ role: 'assistant', content: content || '', reasoning_content: reasoning || '已看过' })
        messages.push({
          role: 'user',
          content: '原因查清了就动手改，不要只写说明。用 patch_file 只改差的那一处，或用 <<<FILE 相对路径 开头、<<<END 结束交全文。'
        })
        continue
      }
      return {
        text: files.join('\n\n') || [content, reasoning].filter(Boolean).join('\n\n'),
        cutOff,
        called,
        exhausted: false
      }
    }
    messages.push({
      role: 'assistant',
      content: content,
      reasoning_content: reasoning || '已看过',
      tool_calls: toolCalls
    })
    for (const call of toolCalls) {
      const name = call.function?.name || ''
      const tool = tools.find((item) => item.name === name)
      called.push(name)
      let result = '没有这个工具。'
      if (tool) {
        try {
          result = String(await tool.run(parseArgs(call.function?.arguments || '{}'))).slice(0, 8000)
        } catch (error) {
          result = error instanceof Error ? error.message : '工具没有跑成'
        }
      }
      messages.push({ role: 'tool', content: result || '没有内容', tool_call_id: call.id || name })
    }
  }
  return { text: files.join('\n\n'), cutOff, called, exhausted: true }
}
