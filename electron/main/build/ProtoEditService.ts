import { isDeliverablePrototypeHtml } from '../agent/protoHtmlValid'
import { readChatCredential } from '../model/ModelConfigService'
import {
  appendMessages,
  appendNeedChange,
  nextMessageId,
  readMessages,
  readPanel,
  readProtoKit,
  readPrototypePages,
  writePrototypeHtml,
  writePrototypePages,
  type ChatMsg,
  type NeedPanelState,
  type PrototypePageRecord
} from '../agent/buildSession'
import { parseProtoEditChat } from '../../../src/utils/protoEditChatParse'
import { wantWechat, wechatChangeLine } from '../../../src/utils/protoFloat'
import { setWechatMode } from '../agent/buildSession'
import { refreshSavedFloats, rewriteProtoBlock, runPageChecks, tidyPage } from './ProtoDesignService'
import { assemblePage, blockHtml, disassemble, replaceBlock } from './protoAssemble'
import { blockShot } from './protoChecks'
import { htmlElements, htmlAttr } from '../../../src/utils/protoHtmlTree'
import { emitProtoWork, type ProtoPageWork, type ProtoWork } from './protoWork'
import { getMainWindow } from '../win'

let editJob: Promise<void> | null = null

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
    step: coding ? '改块' : undefined,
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

/** 在存下的整页 HTML 里找 data-jz-edit-id 所在的顶层板块名；在顶栏/页脚里返回 'header'/'footer' */
function blockOfEditId(html: string, editId: string): string {
  const hit = htmlElements(html).find((el) => htmlAttr(el, 'data-jz-edit-id') === editId)
  if (!hit) return ''
  for (let p: typeof hit | null = hit; p; p = p.parent) {
    if (p.name === 'header') return 'header'
    if (p.name === 'footer') return 'footer'
    if (p.name === 'section' && htmlAttr(p, 'data-block')) return htmlAttr(p, 'data-block') || ''
  }
  return ''
}

async function runEdit(userText: string): Promise<void> {
  const req = parseProtoEditChat(userText)
  if (!req) return
  const panel = readPanel()
  const pages = readPrototypePages()
  const existing = pages.find((p) => p.name === req.pageName)
  if (!existing?.html) throw new Error(`还没有「${req.pageName}」的页面可改`)
  const kit = readProtoKit()
  if (!kit) throw new Error('还没有整站样板，请先重画原型')

  emitProtoWork(workSnapshot(panel, true, existing))
  console.log('[proto] 选中改稿', req.pageName, req.editId)

  const blockName = blockOfEditId(existing.html, req.editId)
  if (blockName === 'header' || blockName === 'footer') {
    throw new Error('顶栏和页脚是全站共用的，请在需求里改栏目或联系方式后重画原型')
  }
  const sections = disassemble(existing.html).sections
  const current = blockName ? blockHtml(sections, blockName) : ''
  if (!current) throw new Error(`没找到选中的这一块，请在预览里重新选中再发`)

  const file = existing.file || kit.siteMap.find((row) => row.name === req.pageName)?.file || 'index.html'
  const draft = kit.drafts[req.pageName] || ''
  const cred = readChatCredential('design')

  // 第一步：按用户要求改这一块（SOP 四）
  const first = await rewriteProtoBlock(cred, kit, req.pageName, blockName, current, draft, [{ block: blockName, kind: 'request', detail: userText }], [])
  if (!first) throw new Error('这一块没能改完，请缩小修改范围再发一次')
  let nextSections = replaceBlock(sections, blockName, first)

  // 第二步：只查这一块，有问题再改一轮
  const checked = await runPageChecks(kit, panel, req.pageName, file, nextSections, draft)
  const blockIssues = checked.issues.filter((issue) => issue.block === blockName)
  if (blockIssues.length) {
    const reportBlock = checked.report.blocks.find((b) => b.name === blockName)
    const shots = reportBlock ? [blockShot(checked.report, 1280, reportBlock), blockShot(checked.report, 375, reportBlock)].filter(Boolean) : []
    const again = await rewriteProtoBlock(cred, kit, req.pageName, blockName, blockHtml(nextSections, blockName), draft, blockIssues, shots)
    if (again) {
      const candidate = replaceBlock(nextSections, blockName, again)
      const recheck = await runPageChecks(kit, panel, req.pageName, file, candidate, draft)
      const left = recheck.issues.filter((issue) => issue.block === blockName)
      if (left.length <= blockIssues.length && recheck.issues.length <= checked.issues.length) {
        nextSections = candidate
      }
    }
  }

  const spec = panel.pages.find((row) => row.name === req.pageName)
  const assembled = assemblePage(kit, { name: req.pageName, file }, nextSections, panel)
  const row = tidyPage({ name: req.pageName, html: assembled, file }, spec, panel, pages)
  row.file = existing.file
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
