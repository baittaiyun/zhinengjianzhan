import { designerPanel, wishBlock } from '../agent/buildSession'
import { usageJson } from '../dashboard/usageLedger'
import { readAgentSkill } from '../agent/readSkill'
import { closePage } from '../agent/protoHtmlExtract'
import { parseDesignBatch } from '../agent/protoParse'
import { isDeliverablePrototypeHtml } from '../agent/protoHtmlValid'
import { chatBody } from '../model/chatRequest'
import { readChatCredential } from '../model/ModelConfigService'
import {
  appendMessages,
  appendNeedChange,
  nextMessageId,
  readMessages,
  readPanel,
  readPrototypePages,
  writePrototypeHtml,
  writePrototypePages,
  type ChatMsg,
  type NeedPanelState,
  type PrototypePageRecord
} from '../agent/buildSession'
import { parseProtoEditChat } from '../../../src/utils/protoEditChatParse'
import { fixFloat, wantWechat, wechatChangeLine, wechatKit } from '../../../src/utils/protoFloat'
import { setWechatMode, wechatQrSrc } from '../agent/buildSession'
import { refreshSavedFloats } from './ProtoDesignService'
import { emitProtoWork, type ProtoPageWork, type ProtoWork } from './protoWork'
import { getMainWindow } from '../win'

const FETCH_MS = 600_000
const MAX_TOKENS = 32_768

let editJob: Promise<void> | null = null

function patchSystemPrompt(panel: NeedPanelState): string {
  return [
    readAgentSkill('global/skills/content-policy.md'),
    readAgentSkill('global/skills/proto.md'),
    readAgentSkill('global/skills/page-design.md'),
    '用户在预览里选中了一块并提了修改要求。你只负责出 HTML，不要写解释。',
    '交付：先一个小 JSON（pages 仅 1 项，name 与当前页一致；images 可 []），紧接着 ```html 围住**完整一页** HTML（含顶栏、页脚，内联 style，不要外链 site.css）。',
    '只改用户要求的部分（如背景、间距、颜色、布局）；其余板块尽量保持原有文案和结构。',
    '必须保留页面上已有的 data-jz-edit-id 属性；不要删掉未改区域的 id。',
    wishBlock(panel) ? `${wishBlock(panel)}\n用户这次在预览里明确提的修改，跟上面冲突时以这次为准。` : '',
    `panel：${JSON.stringify(designerPanel(panel))}`
  ]
    .filter(Boolean)
    .join('\n\n')
}

async function callDesigner(system: string, user: string): Promise<string> {
  const cred = readChatCredential('design')
  const res = await fetch(cred.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cred.apiKey}`,
      'Content-Type': 'application/json'
    },
    signal: AbortSignal.timeout(FETCH_MS),
    body: JSON.stringify(
      chatBody(cred.url, cred.model, [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ], { think: false, cap: 'official', maxCompletionTokens: MAX_TOKENS })
    )
  })
  const body = (await usageJson(res, 'design')) as {
    error?: { message?: string }
    choices?: { message?: { content?: string } }[]
  }
  if (!res.ok) throw new Error(body.error?.message || `设计师接口返回 ${res.status}`)
  return body.choices?.[0]?.message?.content?.trim() || ''
}

function workSnapshot(panel: NeedPanelState, coding: boolean, page?: PrototypePageRecord): ProtoWork {
  const saved = readPrototypePages()
  const pages: ProtoPageWork[] = panel.pages.map((row) => ({
    name: row.name,
    state: saved.some((p) => p.name === row.name && isDeliverablePrototypeHtml(p.html)) ? 'shown' : 'wait'
  }))
  return {
    pages,
    images: [],
    coding,
    page: page ? { name: page.name, html: page.html } : undefined
  }
}

function persistPages(pages: PrototypePageRecord[]): void {
  writePrototypePages(pages)
  const home = pages.find((p) => p.name === '首页' && isDeliverablePrototypeHtml(p.html))
  if (home) writePrototypeHtml(home.html)
}

function notifyProtoChat(message: ChatMsg): void {
  appendMessages('proto', [message])
  getMainWindow()?.webContents.send('jz:build:chatPush', { phase: 'proto' as const, message })
}

function doneText(pageName: string, editId: string): string {
  return `完成了。「${pageName}」里选中的这一块（#${editId}）已按你的要求改好，右侧预览已更新。`
}

async function runEdit(userText: string): Promise<void> {
  const req = parseProtoEditChat(userText)
  if (!req) return
  const panel = readPanel()
  const pages = readPrototypePages()
  const existing = pages.find((p) => p.name === req.pageName)
  if (!existing?.html) throw new Error(`还没有「${req.pageName}」的页面可改`)

  emitProtoWork(workSnapshot(panel, true, existing))
  console.log('[proto] 选中改稿', req.pageName, req.editId)

  const userPrompt = [
    `只改「${req.pageName}」这一页。选中块 data-jz-edit-id="${req.editId}"。`,
    `当前页 HTML（在此基础上改，不要另起空白模板）：`,
    existing.html.length > 120_000 ? `${existing.html.slice(0, 120_000)}\n<!-- 截断 -->` : existing.html,
    '',
    '用户要求：',
    userText
  ].join('\n')

  const content = await callDesigner(patchSystemPrompt(panel), userPrompt)
  const parsed = parseDesignBatch(content)
  let row = parsed.pages.find((p) => p.name === req.pageName) || parsed.pages[0]
  if (!row?.html?.includes('<')) throw new Error('设计师没有返回可用 HTML')
  row = { name: req.pageName, html: fixFloat(closePage(row.html), wechatKit(panel, wechatQrSrc(panel))), file: existing.file }
  if (!isDeliverablePrototypeHtml(row.html)) throw new Error('改稿结果不完整，请再发一次或缩小修改范围')

  const next = pages.map((p) => (p.name === req.pageName ? row : p))
  persistPages(next)
  const noteMatch = userText.match(/我的要求：([\s\S]+)/)
  const note = (noteMatch?.[1] || userText).replace(/\s+/g, ' ').trim().slice(0, 80)
  appendNeedChange(
    'proto',
    `已改动 预览「${req.pageName}」#${req.editId}（AI）：${note || '按对话要求调整'}`
  )
  emitProtoWork(workSnapshot(panel, false, row))
  console.log('[proto] 选中改稿完成', req.pageName, row.html.length)
  notifyProtoChat({
    id: nextMessageId(readMessages('proto')),
    role: 'ai',
    text: doneText(req.pageName, req.editId)
  })
}

/** 对话里说要加或去掉微信客服：程序直接改全站，不交给 AI */
export function applyWechatFromChat(userText: string): '' | 'on' | 'off' {
  const line = wechatChangeLine(userText)
  if (!line) return ''
  const changed = appendNeedChange('proto', line)
  const panel = setWechatMode(line.includes('加上') ? (changed.wechatQr ? 'client' : 'placeholder') : 'none')
  refreshSavedFloats()
  const pages = readPrototypePages()
  const home = pages.find((p) => p.name === '首页') || pages[0]
  emitProtoWork(workSnapshot(panel, false, home))
  console.log('[proto] 对话改微信客服按钮', line)
  return wantWechat(panel) ? 'on' : 'off'
}

/** 预览选中块 → 发到对话后，后台立刻改 HTML 并刷新右侧 */
export function queueProtoEditFromChat(userText: string): boolean {
  if (!parseProtoEditChat(userText)) return false
  const run = () =>
    runEdit(userText).catch((error) => {
      const detail = error instanceof Error ? error.message : '改稿失败'
      console.error('[proto] 选中改稿失败', detail)
      emitProtoWork(workSnapshot(readPanel(), false))
      const req = parseProtoEditChat(userText)
      notifyProtoChat({
        id: nextMessageId(readMessages('proto')),
        role: 'ai',
        text: req
          ? `「${req.pageName}」这一块没能改完：${detail}。你可以缩小修改范围再发一次。`
          : `改稿失败：${detail}。`
      })
    })
  if (editJob) {
    editJob = editJob.then(run)
  } else {
    editJob = run().finally(() => {
      editJob = null
    })
  }
  return true
}

export function protoEditAckText(userText: string): string {
  const req = parseProtoEditChat(userText)
  if (!req) return ''
  return `收到，正在改「${req.pageName}」里选中的这一块（#${req.editId}），右侧预览马上更新。`
}
