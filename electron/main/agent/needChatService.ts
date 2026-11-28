import fs from 'fs'
import { usageJson } from '../dashboard/usageLedger'
import path from 'path'
import { readChatCredential } from '../model/ModelConfigService'
import { chatBody, modelFetch, toApiMessages, type ApiMessage } from '../model/chatRequest'
import { enrichPaletteTitles } from '../../../src/utils/paletteTitles'
import {
  appendMessages,
  applyStageSpec,
  mergePanel,
  nextMessageId,
  readDevProgress,
  readLocalSite,
  readCozeLink,
  readMessages,
  readPanel,
  readProtoBy,
  readPrototypePages,
  writeDevProgress,
  matchIndustry,
  type BuildChatPhase,
  type ChatMsg,
  type NeedPanelState
} from './buildSession'
import { panelFactAnswer, spokenKeepsFacts } from './panelFact'
import { asPanel, outcomeFromComplete, parseJsonObject } from './needOutcomeParse'
import { chatTextOnly, systemPrompt } from './needChatPrompt'
import {
  fallbackReply,
  hasFirstScreenImages,
  heroChoiceFromText,
  isAffirmation,
  nextSlot,
  pendingFromMessage,
  userAskedImages,
  type NeedSlot
} from './needChecklist'
import { applyWechatFromChat, queueProtoEditFromChat, protoEditAckText } from '../build/ProtoEditService'
import { cozeOwnsProto, cozeProtoAck, reviseCozeFromChat } from '../build/cozeProto'
import { protoAgentAck, reviseProtoAgent } from '../build/protoAgent'
import { resumeFinished, runDevAdmin } from '../build/DevJzService'
import { hardcodedOnDisk, prototypeOnDisk, runDevBuild } from '../build/DevBuildService'
import { emitDevWork } from '../build/devWork'
import { downloadLocalSource, setupLocalSite } from '../build/LocalSiteService'
import { fillProtoImages } from '../build/ProtoDesignService'
import {
  applyChatExtras,
  attachFixedStylePalettes,
  currentSelectedPaletteId,
  findPaletteById,
  latestDisplayedPalettes,
  needsPaletteResubmit,
  parsePaletteJson,
  parsePalettesFromText,
  reconcilePaletteSubmission,
  rememberSelectedPalette,
  selectedPaletteId,
  selectedPaletteTitle,
  userAskedPalettes,
  withPaletteIds
} from './paletteSubmit'
import { ensureFirstScreenImages, hideFirstScreenDesignerTalk } from './needChatImages'
import { SLOT_LABEL } from './needChecklist'
import { VISUAL_STYLES } from '../../../src/components/build/visual-styles'
import { parseNeedDocs, type NeedDocFile } from './needDocParse'
import type { ChatPalette, NeedSettled, PanelColumn } from './buildSession'
import { accountDir } from '../auth/userScope'

/** 需求对话排查日志：模型交了什么、程序写了什么、哪里报错 */
function needLog(event: string, data: unknown): void {
  try {
    const file = path.join(accountDir(), 'need-chat.log')
    const text = typeof data === 'string' ? data : JSON.stringify(data)
    fs.appendFileSync(file, `${new Date().toISOString()} ${event} ${text.slice(0, 4000)}
`)
  } catch {
    /* 日志写不进去不影响对话 */
  }
}

/** 模型只交了给用户看的栏目块（「产品中心（A、B、C）」）没交树时，程序按括号拆成下级 */
function columnsFromBlock(items: string[]): PanelColumn[] {
  const out: PanelColumn[] = []
  for (const raw of items) {
    const line = raw.trim()
    if (!line) continue
    const matched = line.match(/^(.+?)\s*[（(]([^（）()]+)[）)]\s*$/)
    if (!matched) {
      out.push({ name: line, children: [] })
      continue
    }
    const children = matched[2].split(/[、，,/／]/).map((name) => name.trim()).filter(Boolean)
    out.push({ name: matched[1].trim(), children: children.map((name) => ({ name, children: [] })) })
  }
  if (!out.some((item) => item.name === '首页')) out.unshift({ name: '首页', children: [] })
  return out
}

function chatSlot(phase: BuildChatPhase): 'need' | 'design' | 'code' {
  if (phase === 'dev') return 'code'
  if (phase === 'proto') return 'design'
  return 'need'
}

function chatTimeout(phase: BuildChatPhase): number {
  return phase === 'need' ? 180_000 : 600_000
}

async function complete(
  phase: BuildChatPhase,
  history: ChatMsg[],
  options?: { think?: boolean; maxTokens?: number; slot?: NeedSlot }
): Promise<{ content: string; think: string }> {
  const cred = readChatCredential(chatSlot(phase))
  const panel = readPanel()
  const system: ApiMessage = { role: 'system', content: systemPrompt(phase, panel, options?.slot) }
  const ask = async (fillMissingThink: boolean) => {
    const res = await modelFetch(cred.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cred.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(
        chatBody(cred.url, cred.model, [system, ...toApiMessages(history, fillMissingThink)], {
          think: options?.think !== false,
          maxTokens: options?.maxTokens
        })
      )
    }, chatTimeout(phase))
    const body = (await usageJson(res, chatSlot(phase))) as {
      error?: { message?: string }
      choices?: { message?: { content?: string; reasoning_content?: string } }[]
    }
    return { res, body }
  }
  let asked: { res: Response; body: { error?: { message?: string }; choices?: { message?: { content?: string; reasoning_content?: string } }[] } }
  try {
    asked = await ask(false)
  } catch (error) {
    const text = error instanceof Error ? error.message : ''
    if (phase === 'need' || !text.includes('还没写完')) throw error
    asked = await ask(false)
  }
  let { res, body } = asked
  const missingThink = !res.ok && /reasoning_content/i.test(body.error?.message || '')
  if (missingThink) ({ res, body } = await ask(true))
  if (!res.ok) throw new Error(body.error?.message || `模型接口返回 ${res.status}`)
  const message = body.choices?.[0]?.message
  const content = message?.content?.trim() || ''
  if (!content) throw new Error('模型没有返回内容')
  return { content, think: message?.reasoning_content?.trim() || '' }
}

async function speakPanelFacts(question: string, facts: string): Promise<string> {
  const cred = readChatCredential('need')
  const system =
    '你是建站项目经理。根据「当前事实」用口语短句回答，像当面说。事实里的名字和色号必须原样说出来，不能改成别的颜色。不要提事实里没有的内容，不要提对话里旧的说法。不要输出 JSON。'
  const res = await modelFetch(cred.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cred.apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(
      chatBody(
        cred.url,
        cred.model,
        [
          { role: 'system', content: system },
          { role: 'user', content: `用户问：${question}\n当前事实：${facts}` }
        ],
        { maxTokens: 240, think: false }
      )
    )
  })
  const body = (await usageJson(res, 'need')) as {
    choices?: { message?: { content?: string } }[]
  }
  const spoken = body.choices?.[0]?.message?.content?.trim() || ''
  return spokenKeepsFacts(facts, spoken) ? spoken : facts
}

async function completePalettes(
  phase: BuildChatPhase,
  userText: string,
  answer: string
): Promise<ChatPalette[] | undefined> {
  const cred = readChatCredential(phase === 'proto' ? 'design' : 'need')
  const system: ApiMessage = {
    role: 'system',
    content:
      '你只生成网页配色 JSON，不聊天，不输出 Markdown。严格返回 {"palettes":[...]}。palettes 必须有 3 套；每套含 title 和 colors；colors 必须依次为主色、辅助色、点缀色，color 必须是 #RRGGBB。三套颜色要明显不同。'
  }
  const prompt: ApiMessage = {
    role: 'user',
    content: `用户要求：${userText}\n上一条回答：${answer}\n请输出新的三套配色。`
  }
  const res = await modelFetch(cred.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cred.apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(chatBody(cred.url, cred.model, [system, prompt], { maxTokens: 700, think: false }))
  })
  const body = (await usageJson(res, 'need')) as {
    error?: { message?: string }
    choices?: { message?: { content?: string; reasoning_content?: string } }[]
  }
  if (!res.ok) throw new Error(body.error?.message || `配色接口返回 ${res.status}`)
  const result = body.choices?.[0]?.message
  const content = result?.content || ''
  const reasoning = result?.reasoning_content || ''
  return (
    parsePaletteJson(content) ||
    parsePaletteJson(reasoning) ||
    parsePalettesFromText(content) ||
    parsePalettesFromText(reasoning)
  )
}

async function sendDevChat(text: string): Promise<{ message: ChatMsg; panel: NeedPanelState }> {
  const existing = readMessages('dev')
  const user: ChatMsg = { id: nextMessageId(existing), role: 'user', text: text.trim() }
  if (!user.text) throw new Error('请先写一句话')
  const history: ChatMsg[] = [...existing, user]
  const raw = await complete('dev', history, { think: false, maxTokens: 600 })
  const spoken = raw.content.split(/```|<!DOCTYPE|<html/i)[0].trim()
  const message: ChatMsg = {
    id: nextMessageId(history),
    role: 'ai',
    text: spoken || '我按确认过的需求和原型来。你直接说要改哪一页。'
  }
  if (raw.think) message.reasoning = raw.think
  appendMessages('dev', [user, message])
  return { message, panel: readPanel() }
}

let devKickoff: Promise<{ message: ChatMsg; panel: NeedPanelState }> | null = null

export function startDevKickoff(): Promise<{ message: ChatMsg; panel: NeedPanelState }> {
  if (!devKickoff) {
    devKickoff = runDevKickoff().finally(() => {
      devKickoff = null
    })
  }
  return devKickoff
}

function devMessage(text: string): { message: ChatMsg; panel: NeedPanelState } {
  const message: ChatMsg = {
    id: nextMessageId(readMessages('dev')),
    role: 'ai',
    text
  }
  appendMessages('dev', [message])
  return { message, panel: readPanel() }
}

async function runDevKickoff(): Promise<{ message: ChatMsg; panel: NeedPanelState }> {
  try {
    if (!readPrototypePages().some((page) => page.html.includes('<'))) {
      const coze = readCozeLink()
      return devMessage(
        coze?.projectId
          ? '还没有确认过的原型页面。扣子预览还停在原型里，开发阶段先不接。'
          : '还没有确认过的原型页面。'
      )
    }
    emitDevWork({ coding: true, file: '', files: [], note: '生成图片中' })
    const shot = await fillProtoImages((done, total) => {
      emitDevWork({ coding: true, file: '', files: [], note: `生成图片中 ${done}/${total}` })
    }).catch((error) => {
      console.warn('[dev] 确认原型后生图失败，先进开发', error instanceof Error ? error.message : error)
      return null
    })
    if (shot?.missing.length) console.warn('[dev] 有图片没生成出来', shot.missing.join('、'))
    let site = readLocalSite()
    const installed = (root: string) =>
      fs.existsSync(path.join(root, 'application', 'admin', 'command', 'Install', 'install.lock'))
    if (!site?.root || !installed(site.root)) {
      emitDevWork({ coding: true, file: '', files: [], note: '安装中' })
      if (!site?.root || !fs.existsSync(site.root)) await setupLocalSite()
      await downloadLocalSource()
      site = readLocalSite()
    }
    const progress = site?.root ? resumeFinished(site.root, readDevProgress()) : readDevProgress()
    writeDevProgress(progress)
    let hardcoded: { page: string; words: string[] }[] = []
    if (!site?.root || !prototypeOnDisk(site.root)) {
      emitDevWork({ coding: true, file: '', files: [], note: '开发中' })
      const built = await runDevBuild()
      hardcoded = built.hardcoded || []
      writeDevProgress({ ...readDevProgress(), copied: true })
    } else {
      hardcoded = hardcodedOnDisk(site.root)
    }
    const admin = await runDevAdmin(readDevProgress().finished, hardcoded)
    writeDevProgress({ copied: true, finished: admin.finished, done: admin.done })
    emitDevWork({
      coding: false,
      file: admin.files[admin.files.length - 1] || '',
      files: admin.files,
      note: admin.done ? '' : admin.summary.replace(/^还没开发完成。?/, '') || '还没开发完成',
      done: admin.done
    })
    const message: ChatMsg = {
      id: nextMessageId(readMessages('dev')),
      role: 'ai',
      text: admin.summary
    }
    appendMessages('dev', [message])
    return { message, panel: readPanel() }
  } catch (error) {
    emitDevWork({ coding: false, file: '', files: [], note: '' })
    const message: ChatMsg = {
      id: nextMessageId([]),
      role: 'ai',
      text: error instanceof Error ? error.message : '开发写文件失败'
    }
    appendMessages('dev', [message])
    return { message, panel: readPanel() }
  }
}

/**
 * 模型经常只说人话、不按三段格式交【提交数据】。这时另起一个不思考的小调用，只负责把本轮该写进右侧的数据整理成 JSON。
 * 说话和记录分开，哪边出问题都不影响另一边。
 */
async function extractNeedData(
  history: ChatMsg[],
  answer: string,
  panel: NeedPanelState,
  slot: NeedSlot
): Promise<Record<string, unknown> | null> {
  const cred = readChatCredential('need')
  const recent = history.slice(-12).map((item) => `${item.role === 'user' ? '用户' : '经理'}：${item.text}`).join('\n')
  const system: ApiMessage = {
    role: 'system',
    content: [
      '你是建站需求的记录员，不跟用户说话。根据最近的对话和经理刚说的话，把应该写进右侧需求面板的数据整理成一个 JSON，只输出 JSON，不要解释，不要 Markdown。',
      '字段都放在 panel 里：brand（公司名）、industry（行业原话）、purpose（网站用途一句话）、audience（b 企业 / c 个人 / both）、columns（栏目树 [{name, children:[{name}]}]，首页必有且无下级，有下级的产品收在一级栏目下）、pages（[{name, kind, brief}]，kind 用 宣传页/单页/列表页/详情页/列表加详情，brief 写从上到下的板块；经理刚说过各页怎么排就把它整理进来）、styleId（clean-blue/tech-dark/biz-gray/vivid）、heroStyle（hero/banner，只在用户自己说了选哪种时写，经理推荐的不算）、slogan、phone（电话）、address（地址）、hours（工作时间）、email（邮箱）、icp（备案号）、reference（旧网站或参考站）、must、mustNot（用户说不要的，比如说"不要邮箱"就写 mustNot:["邮箱"]）、notes（待补项写成一句"待补：……"，只列用户还没给的）。用户报的电话、地址、工作时间、邮箱、备案号必须落到对应字段，不要只写进 notes。',
      'JSON 顶层还可以有：settled（数组，用户对经理上一轮提的栏目点了头就写 ["columns"]）；columns（给用户看的栏目块 {"title":"栏目","items":[...]}，经理这轮刚列出一版栏目时才写，有下级的在括号里列出）；selectedPaletteId（用户选了对话里刚展示的某套配色时，写系统提示里的编号）；images（只在经理这轮正在问首屏 Hero/Banner 时写两张 [{title:"第一套 Hero",prompt}, {title:"第二套 Banner",prompt}]）。',
      '只写对话里确实说过或经理确实定下的内容；右侧已有且没变的不用重复；用户说过但右侧还空着的（见下面"还空着"），这次补上。没有任何新数据就输出 {}。',
      REPLY_FIELDS_NOTE
    ].join('\n')
  }
  const user: ApiMessage = {
    role: 'user',
    content: `右侧目前已有：${JSON.stringify({ brand: panel.brand, industry: panel.industry, purpose: panel.purpose, audience: panel.audience, columns: panel.columns, pages: panel.pages.map((p) => p.name), styleId: panel.styleId, heroStyle: panel.heroStyle, phone: panel.phone, address: panel.address, hours: panel.hours, email: panel.email, icp: panel.icp, logo: panel.logo ? '已传' : '', mustNot: panel.mustNot, settled: panel.settled, pending: panel.pending })}
还空着、这轮在问：${SLOT_LABEL[slot]}

最近对话：
${recent}

经理刚回复：${answer}

请输出 JSON。`
  }
  try {
    const res = await modelFetch(cred.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cred.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(chatBody(cred.url, cred.model, [system, user], { think: false, maxTokens: 1200 }))
    }, 120_000)
    const body = (await usageJson(res, 'need')) as { choices?: { message?: { content?: string; reasoning_content?: string } }[] }
    const content = body.choices?.[0]?.message?.content || ''
    const data = parseJsonObject(content) || parseJsonObject(body.choices?.[0]?.message?.reasoning_content || '')
    needLog('extract', { slot, content: content.slice(0, 1500) })
    return data && Object.keys(data).length ? data : null
  } catch (error) {
    needLog('extract-error', error instanceof Error ? error.message : String(error))
    return null
  }
}

const REPLY_FIELDS_NOTE = '示例一：{"panel":{"purpose":"让客户了解后留下联系方式","audience":"b","columns":[{"name":"首页","children":[]},{"name":"产品中心","children":[{"name":"SaaS 电商"},{"name":"预约系统"}]},{"name":"关于我们","children":[]}]},"settled":["columns"]}\n示例二（资料那轮）：{"panel":{"phone":"15200000000","address":"四川成都","hours":"周一到周五 9:00–17:00","mustNot":["邮箱"],"notes":"待补：Logo、备案号、公司介绍文字"}}'

export async function sendBuildChat(
  phase: BuildChatPhase,
  text: string,
  files: NeedDocFile[] = []
): Promise<{ message: ChatMsg; panel: NeedPanelState }> {
  if (phase === 'dev') return sendDevChat(text)
  const existing = readMessages(phase)
  const parsedDocs = files.length ? await parseNeedDocs(files) : null
  const user: ChatMsg = {
    id: nextMessageId(existing),
    role: 'user',
    text: text.trim() || (parsedDocs ? '请根据我附上的文件整理需求。' : '')
  }
  if (parsedDocs) {
    user.files = parsedDocs.names.map((name) => ({ name }))
    user.docText = parsedDocs.docText
  }
  if (!user.text) throw new Error('请先写一句话')
  const history: ChatMsg[] = [...existing, user]
  const panelNow = readPanel()
  const facts = phase === 'need' && !parsedDocs ? panelFactAnswer(user.text, panelNow) : null
  if (facts) {
    const message: ChatMsg = { id: nextMessageId(history), role: 'ai', text: await speakPanelFacts(user.text, facts) }
    appendMessages(phase, [user, message])
    return { message, panel: readPanel() }
  }
  if (phase === 'proto') {
    appendMessages(phase, [user])
    if (cozeOwnsProto()) {
      const message: ChatMsg = {
        id: nextMessageId([...existing, user]),
        role: 'ai',
        text: cozeProtoAck(user.text)
      }
      appendMessages(phase, [message])
      void reviseCozeFromChat(user.text)
      return { message, panel: readPanel() }
    }
    if (readProtoBy() === 'agent') {
      const wx = applyWechatFromChat(user.text)
      if (wx) {
        const message: ChatMsg = {
          id: nextMessageId([...existing, user]),
          role: 'ai',
          text:
            wx === 'on'
              ? '好，每一页右下角、返回顶部上面都加上了微信客服按钮（微信官方图标），鼠标放上去会弹出二维码卡片。二维码现在是占位码，等你在需求面板「微信客服」里传了真码就换上。'
              : '好，每一页右下角的微信客服按钮都去掉了，返回顶部还在。'
        }
        appendMessages(phase, [message])
        return { message, panel: readPanel() }
      }
      const message: ChatMsg = {
        id: nextMessageId([...existing, user]),
        role: 'ai',
        text: protoAgentAck(user.text)
      }
      appendMessages(phase, [message])
      void reviseProtoAgent(user.text)
      return { message, panel: readPanel() }
    }
    if (queueProtoEditFromChat(user.text)) {
      const message: ChatMsg = {
        id: nextMessageId([...existing, user]),
        role: 'ai',
        text: protoEditAckText(user.text)
      }
      appendMessages(phase, [message])
      return { message, panel: readPanel() }
    }
    const wx = applyWechatFromChat(user.text)
    if (wx) {
      const message: ChatMsg = {
        id: nextMessageId([...existing, user]),
        role: 'ai',
        text:
          wx === 'on'
            ? '好，每一页右下角、返回顶部上面都加上了微信客服按钮（微信官方图标），鼠标放上去会弹出二维码卡片。二维码现在是占位码，等你在需求面板「微信客服」里传了真码就换上。'
            : '好，每一页右下角的微信客服按钮都去掉了，返回顶部还在。'
      }
      appendMessages(phase, [message])
      return { message, panel: readPanel() }
    }
    const raw = await complete('proto', history, { think: false, maxTokens: 280 })
    const parsed = outcomeFromComplete(raw.content, raw.think)
    const message: ChatMsg = { id: nextMessageId(history), role: 'ai', text: chatTextOnly(parsed.text || '好。') }
    if (parsed.summary) message.think = parsed.summary
    if (raw.think) message.reasoning = raw.think
    if (mayChangeNeed(user.text)) await recordProtoNeedChange(user.text, message.text)
    appendMessages(phase, [user, message])
    return { message, panel: readPanel() }
  }

  // 需求阶段：程序按清单算出这轮该问哪件，模型只负责说人话和提数据
  const slot = nextSlot(panelNow)
  try {
    return await needTurn(phase, user, history, panelNow, slot)
  } catch (error) {
    needLog('error', { slot, user: user.text, message: error instanceof Error ? `${error.message}
${error.stack || ''}` : String(error) })
    throw error
  }
}

async function needTurn(
  phase: BuildChatPhase,
  user: ChatMsg,
  history: ChatMsg[],
  panelNow: NeedPanelState,
  slot: NeedSlot
): Promise<{ message: ChatMsg; panel: NeedPanelState }> {
  const existing = history.slice(0, -1)
  const raw = await complete(phase, history, { slot })
  const parsed = outcomeFromComplete(raw.content, raw.think)
  needLog('model', { slot, user: user.text, data: parsed.data, text: parsed.text.slice(0, 200), raw: raw.content.slice(0, 1200) })
  if (!parsed.data) parsed.data = await extractNeedData(history, parsed.text, panelNow, slot)
  const message: ChatMsg = { id: nextMessageId(history), role: 'ai', text: parsed.text }
  if (parsed.summary) message.think = parsed.summary
  applyChatExtras(message, parsed.data)

  const selectedBefore = currentSelectedPaletteId()
  const picked =
    findPaletteById(history, selectedPaletteId(parsed.data)) ||
    latestDisplayedPalettes(history).find((palette) => palette.title.trim() === selectedPaletteTitle(parsed.data))
  const keepChosen = Boolean(selectedBefore) && !userAskedPalettes(user.text)
  // 该定视觉方向这一轮，程序直接挂四套方向色块，不靠回答里有没有念出四个名字
  const offerStyles = slot === 'style' && !panelNow.styleId && !picked && !userAskedPalettes(user.text)
  if (keepChosen) {
    message.palettes = undefined
    message.paletteSettled = true
  } else if (picked) {
    message.palettes = undefined
    message.paletteSettled = true
    if (picked.id) rememberSelectedPalette(picked.id)
  } else if (!offerStyles) {
    if (!message.palettes?.length) {
      const fromText =
        parsePalettesFromText(message.text) ||
        parsePalettesFromText(raw.think) ||
        parsePalettesFromText(raw.content)
      if (fromText?.length) message.palettes = enrichPaletteTitles(fromText, message.text)
    }
    if (needsPaletteResubmit(user.text, message.text, message.palettes)) {
      const palettes =
        message.palettes ||
        parsePalettesFromText(raw.think) ||
        (await completePalettes(phase, user.text, message.text))
      if (!palettes?.length) throw new Error('配色数据格式不完整，请再试一次。')
      message.palettes = enrichPaletteTitles(palettes, message.text)
    }
  }
  // 四套方向色块统一在写完本轮数据后再决定挂不挂（见下方），避免用户这句正在选方向还被再挂一遍
  if (message.palettes?.length) message.palettes = withPaletteIds(message.id || 'm0', message.palettes)

  // 首屏样图在写完本轮数据后再决定出不出（见下方）：用户这句已选了就不出；上一轮模型提前问首屏也要跟着出
  hideFirstScreenDesignerTalk(message)

  let patch = asPanel(parsed.data)
  patch = reconcilePaletteSubmission(history, parsed.data, patch)
  if (message.columns?.items.length && !patch?.columns?.length) {
    patch = { ...(patch || {}), columns: columnsFromBlock(message.columns.items) }
  }
  const lastAssistant = [...existing].reverse().find((item) => item.role === 'ai')
  const askedFirstScreenBefore =
    panelNow.pending === 'firstScreen' || hasFirstScreenImages(existing) || talksFirstScreen(lastAssistant?.text || '')
  if (!panelNow.heroStyle && !patch?.heroStyle && askedFirstScreenBefore) {
    const hero = heroChoiceFromText(user.text)
    if (hero) patch = { ...(patch || {}), heroStyle: hero }
  }
  // 首屏只认用户自己的选择：模型/记录器推荐的那套不算选定，否则首屏那一步会被跳过、样图不出
  if (patch?.heroStyle && !heroChoiceFromText(user.text) && !askedFirstScreenBefore) {
    delete patch.heroStyle
    if (!Object.keys(patch).length) patch = null
  }
  const settled: NeedSettled = { ...(patch?.settled || {}) }
  if (panelNow.pending === 'columns' && isAffirmation(user.text)) settled.columns = true
  if (patch?.pages?.length) settled.pages = true
  if (slot === 'extras') settled.extrasAsked = true
  if (Object.keys(settled).length) patch = { ...(patch || {}), settled }
  // 用户用文字选了方向、没点色块：颜色按该方向默认三色填上
  if (patch?.styleId && !patch.colors?.length && !panelNow.colors.length) {
    const style = VISUAL_STYLES.find((item) => item.id === patch?.styleId)
    if (style) patch.colors = style.colors.map((color) => ({ ...color }))
  }
  if (patch) {
    if (patch.industry) patch.industry = matchIndustry(patch.industry)
    mergePanel(patch)
  }
  const after = readPanel()
  // 模型可能比清单先一步跳到视觉方向：按写完数据后的状态和回复内容再补挂四套色块
  const talksStyles = (message.text.match(/干净专业|科技深色|商务简约|活力现代/g) || []).length >= 2
  if (!after.styleId && !picked && !keepChosen && !message.palettes?.length && (nextSlot(after) === 'style' || talksStyles)) {
    attachFixedStylePalettes(message)
    message.palettes = withPaletteIds(message.id || 'm0', message.palettes)
  }
  // 样图只在正在问首屏、用户还没选、历史里也没有时出一次；用户明确要重出才再生。模型其他轮交的 images 一律不理
  if (!after.heroStyle && !hasFirstScreenImages(existing) && (nextSlot(after) === 'firstScreen' || talksFirstScreen(message.text))) {
    await ensureFirstScreenImages(message, parsed.data, after, existing)
  } else if (userAskedImages(user.text) && !after.heroStyle) {
    await ensureFirstScreenImages(message, parsed.data, after, [])
  }
  const pending = pendingFromMessage(message, slot, after)
  if (pending !== after.pending) mergePanel({ pending })
  needLog('panel', { slot, patch, pending, next: nextSlot(readPanel()) })
  if (!message.text.trim()) message.text = fallbackReply(after, nextSlot(after))

  const stored: ChatMsg = { ...message }
  if (raw.think) stored.reasoning = raw.think
  appendMessages(phase, [user, stored])
  return { message, panel: readPanel() }
}

function talksFirstScreen(text: string): boolean {
  const compact = text.replace(/\s/g, '').toLowerCase()
  const hero = /分栏|hero|左边放|左字右图/.test(compact)
  const banner = /整屏|通栏|banner|大图/.test(compact)
  return hero && banner
}

function mayChangeNeed(text: string): boolean {
  return /栏目|页面|不要|改成|换成|去掉|加上|删掉|联系|电话|邮箱|地址|首页|关于|服务|产品/.test(text)
}

async function recordProtoNeedChange(userText: string, designerText: string): Promise<void> {
  const panel = readPanel()
  const current = panel.protoSpec || panel.needBaseline || panel
  const cred = readChatCredential('need')
  const system: ApiMessage = {
    role: 'system',
    content: [
      '你是需求经理，不跟用户说话。用户刚在原型阶段跟原型师说了一句，原型师已经回复。',
      '只改样子、间距、好不好看：只输出无。',
      '改了栏目、某一页放什么、联系方式、明确要或不要：整理进变动后的需求，不要照抄原话。只输出一个 JSON。改过的页放进 pages，每项含 name、kind、brief，只写改过的页。栏目变了再加 columns。不要改品牌，不要重写没提到的页。'
    ].join('\n')
  }
  const ask: ApiMessage = {
    role: 'user',
    content: `当前原型需求：${JSON.stringify({ columns: current.columns, pages: current.pages })}\n用户说：${userText}\n原型师回：${designerText}`
  }
  const res = await modelFetch(cred.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cred.apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(chatBody(cred.url, cred.model, [system, ask], { think: false, maxTokens: 800 }))
  })
  const body = (await usageJson(res, 'need')) as {
    choices?: { message?: { content?: string; reasoning_content?: string } }[]
  }
  const content = body.choices?.[0]?.message?.content?.trim() || ''
  const think = body.choices?.[0]?.message?.reasoning_content?.trim() || ''
  if (!content || content === '无' || content === '无。') return
  const parsed = outcomeFromComplete(content, think)
  const patch = asPanel(parsed.data)
  if (!patch?.pages?.length && !patch?.columns?.length) return
  applyStageSpec('proto', patch)
}

export async function pingModelSlot(slot: 'need' | 'design' | 'code'): Promise<string> {
  const cred = readChatCredential(slot)
  const res = await modelFetch(cred.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cred.apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(
      chatBody(cred.url, cred.model, [{ role: 'user', content: '回复一个字：好' }], { maxTokens: 64, think: false })
    )
  })
  const body = (await usageJson(res, slot)) as { error?: { message?: string } }
  if (!res.ok) throw new Error(body.error?.message || `模型接口返回 ${res.status}`)
  return '接口通了'
}
