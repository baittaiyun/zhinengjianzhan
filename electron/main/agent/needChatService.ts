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
  readMessages,
  readPanel,
  writeDevProgress,
  matchIndustry,
  type BuildChatPhase,
  type ChatMsg,
  type NeedPanelState
} from './buildSession'
import { panelFactAnswer, spokenKeepsFacts } from './panelFact'
import { asPanel, outcomeFromComplete, imageRequestsFromData, wishesFromText } from './needOutcomeParse'
import {
  REPLY_FORMAT,
  THINK_LANG,
  chatTextOnly,
  firstScreenOverdue,
  systemPrompt
} from './needChatPrompt'
import { applyWechatFromChat, queueProtoEditFromChat, protoEditAckText } from '../build/ProtoEditService'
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
  shouldForceStylePalettes,
  userAskedPalettes,
  withPaletteIds
} from './paletteSubmit'
import { attachChatImages, ensureFirstScreenImages, hideFirstScreenDesignerTalk } from './needChatImages'
import { parseNeedDocs, type NeedDocFile } from './needDocParse'
import type { ChatPalette } from './buildSession'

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
  options?: { think?: boolean; maxTokens?: number }
): Promise<{ content: string; think: string }> {
  const cred = readChatCredential(chatSlot(phase))
  const panel = readPanel()
  const system: ApiMessage = { role: 'system', content: systemPrompt(phase, panel) }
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

async function completeFirstScreen(phase: BuildChatPhase, panel: NeedPanelState) {
  const cred = readChatCredential(phase === 'proto' ? 'design' : 'need')
  const system: ApiMessage = {
    role: 'system',
    content: [
      THINK_LANG,
      '你是建站项目经理。本轮只问首页首屏，不要收尾，不要引导点确认。',
      '【回答】只对用户说两种做法，空行分开：先一句说明请他挑；再写“第一套是 Hero。左边放字和按钮，右边放图。”；再写“第二套是 Banner。整屏一张大图，字叠在图上。”；最后让他说第一套还是第二套。不要把给设计师看的长段念出来。',
      '【提交数据】必须含 images，两张：[{"title":"第一套 Hero","prompt":"..."},{"title":"第二套 Banner","prompt":"..."}]。prompt 按这个站现写，写成能直接生图的网页UI设计说明。',
      REPLY_FORMAT,
      `这个站：${JSON.stringify(panel)}`
    ].join('\n\n')
  }
  const prompt: ApiMessage = {
    role: 'user',
    content: '首页种类已经点过头。按「首屏」主动问 Hero 还是 Banner，并交两张样图的 images。'
  }
  const res = await modelFetch(cred.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cred.apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(chatBody(cred.url, cred.model, [system, prompt], { think: true }))
  })
  const body = (await usageJson(res, 'need')) as {
    error?: { message?: string }
    choices?: { message?: { content?: string; reasoning_content?: string } }[]
  }
  if (!res.ok) throw new Error(body.error?.message || `首屏接口返回 ${res.status}`)
  const content = body.choices?.[0]?.message?.content?.trim() || ''
  const think = body.choices?.[0]?.message?.reasoning_content?.trim() || ''
  if (!content) throw new Error('首屏没有返回内容')
  const parsed = outcomeFromComplete(content, think)
  if (!imageRequestsFromData(parsed.data).length) throw new Error('首屏样图没有出来，请再试一次。')
  return parsed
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
  if (
    phase === 'need' &&
    !parsedDocs &&
    !userAskedPalettes(user.text) &&
    firstScreenOverdue(existing, panelNow, { role: 'ai', text: '' })
  ) {
    const screen = await completeFirstScreen(phase, panelNow)
    const message: ChatMsg = { id: nextMessageId(history), role: 'ai', text: screen.text || '好。' }
    if (screen.summary) message.think = screen.summary
    await attachChatImages(message, screen.data)
    if (!message.images?.length) throw new Error('首屏样图没有出来，请再试一次。')
    hideFirstScreenDesignerTalk(message)
    if (!panelNow.styleId && shouldForceStylePalettes(panelNow, message, user.text)) attachFixedStylePalettes(message)
    appendMessages(phase, [user, message])
    return { message, panel: readPanel() }
  }
  if (phase === 'proto') {
    appendMessages(phase, [user])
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
            ? '好，每一页右下角、返回顶部上面都加上了微信客服按钮（微信官方图标），鼠标放上去会弹出二维码卡片。二维码现在是占位，开发时换成后台站点设置里的二维码。'
            : '好，每一页右下角的微信客服按钮都去掉了，返回顶部和进场动效还在。'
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
  const raw = await complete(phase, history)
  const parsed = outcomeFromComplete(raw.content, raw.think)
  const message: ChatMsg = { id: nextMessageId(history), role: 'ai', text: parsed.text || '好。' }
  if (parsed.summary) message.think = parsed.summary
  applyChatExtras(message, parsed.data)
  const forceStyles = shouldForceStylePalettes(readPanel(), message, user.text)
  const selectedBefore = currentSelectedPaletteId()
  const picked =
    findPaletteById(history, selectedPaletteId(parsed.data)) ||
    latestDisplayedPalettes(history).find((palette) => palette.title.trim() === selectedPaletteTitle(parsed.data))
  const keepChosen = Boolean(selectedBefore) && !userAskedPalettes(user.text)
  if (keepChosen) {
    message.palettes = undefined
    message.paletteSettled = true
  } else if (picked) {
    message.palettes = undefined
    message.paletteSettled = true
    if (picked.id) rememberSelectedPalette(picked.id)
  } else if (!forceStyles) {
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
  if (message.palettes?.length) message.palettes = withPaletteIds(message.id || 'm0', message.palettes)
  await attachChatImages(message, parsed.data)
  if (phase === 'need') {
    await ensureFirstScreenImages(message, parsed.data)
    if (firstScreenOverdue(history, readPanel(), message)) {
      const screen = await completeFirstScreen(phase, readPanel())
      message.text = screen.text || message.text
      if (screen.summary) message.think = screen.summary
      await attachChatImages(message, screen.data)
      if (!message.images?.length) throw new Error('首屏样图没有出来，请再试一次。')
    }
    hideFirstScreenDesignerTalk(message)
  }
  if (!keepChosen && !picked && shouldForceStylePalettes(readPanel(), message, user.text)) attachFixedStylePalettes(message)

  let patch = asPanel(parsed.data)
  patch = reconcilePaletteSubmission(history, parsed.data, patch)
  if (phase === 'need' && !patch?.must?.length && !patch?.mustNot?.length) {
    const said = wishesFromText(user.text)
    if (said.must.length || said.mustNot.length) {
      console.warn('[need] AI 没交要与不要清单，按原话补上', said)
      patch = { ...(patch || {}), ...(said.must.length ? { must: said.must } : {}), ...(said.mustNot.length ? { mustNot: said.mustNot } : {}) }
    }
  }
  if (patch) {
    if (patch.industry) patch.industry = matchIndustry(patch.industry)
    mergePanel(patch)
  }
  const stored: ChatMsg = { ...message }
  if (raw.think) stored.reasoning = raw.think
  appendMessages(phase, [user, stored])
  return { message, panel: readPanel() }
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
