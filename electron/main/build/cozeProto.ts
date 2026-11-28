import { execFile, spawn, type ChildProcess } from 'child_process'
import fs from 'fs'
import path from 'path'
import { promisify } from 'util'
import {
  appendMessages,
  nextMessageId,
  clearCozeLink,
  readCozeLink,
  readMessages,
  readPanel,
  readProtoBy,
  readPrototypeHtml,
  writeCozeLink,
  writePrototypeHtml,
  type ChatMsg,
  type NeedPanelState,
  type PanelColumn
} from '../agent/buildSession'
import { cozePreviewFrame, cozePreviewStillLive, onCozePreviewTurnLocal, prepareCozePreview } from './cozeLocalPreview'
import { emitProtoWork } from './protoWork'
import { getMainWindow } from '../win'

const execFileAsync = promisify(execFile)

const INSTALL_HINT =
  '本机还没有扣子命令行。请先打开命令行执行：npm install -g @coze/cli --foreground-scripts ，然后再执行：coze auth login 。登录完成后，回到这里再点一次「确认需求，AI 开始画原型」。'
const LOGIN_HINT =
  '本机的扣子命令行还没登录。请在命令行执行：coze auth login 。登录完成后，回到这里再点一次「确认需求，AI 开始画原型」。'
const NODE_HINT = '找到了扣子命令行，但没有找到本机的 Node.js。请先安装 Node.js，再执行 coze auth login 。'

const DONE = new Set(['done', 'completed', 'complete', 'success', 'succeeded', 'finished'])
const FAIL = new Set(['failed', 'error', 'cancelled', 'canceled'])

type CozeLink = NonNullable<ReturnType<typeof readCozeLink>>
type Launcher = { node: string; script: string }
type RunResult = { code: number | null; stdout: string; stderr: string; timedOut: boolean }
type Snap = { state: 'done' | 'failed' | 'running' | 'error'; detail: string }

let launcherCache: Launcher | null = null
let owns = false
let tail: Promise<unknown> = Promise.resolve()

/** 这一轮原型归扣子。本机工具循环画页，或 JZ_PROTO_LOCAL=1 的旧画页，都不归扣子。 */
export function cozeOwnsProto(): boolean {
  if (process.env.JZ_PROTO_LOCAL === '1') return false
  if (readProtoBy() === 'agent') return false
  return owns || Boolean(readCozeLink()?.projectId)
}

/** 这一站改由本机画页。扣子上的项目不删，只是这条会话不再把对话发回去。 */
export function releaseCozeProto(): void {
  owns = false
  clearCozeLink()
}

export function cozeProtoAck(text: string): string {
  return previewOnly(text) ? '我去看扣子预览好了没有，好了就更新到右边。' : '好，这句话发给扣子，改的是同一个项目。'
}

export function runCozePrototype(): Promise<{ panel: NeedPanelState; html: string }> {
  owns = true
  return enqueue(() => runInner()).catch((error: unknown) => {
    if (!readCozeLink()?.projectId) owns = false
    const text = error instanceof Error ? error.message : '扣子没有开始'
    pushNote(text)
    emit(false, '')
    throw error
  })
}

export function reviseCozeFromChat(text: string): Promise<void> {
  return enqueue(() => reviseInner(text)).catch((error: unknown) => {
    pushNote(error instanceof Error ? error.message : '扣子没有改成')
    emit(false, '')
  })
}

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = tail.then(job, job)
  tail = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

async function runInner(): Promise<{ panel: NeedPanelState; html: string }> {
  emit(true, '交给扣子')
  await assertReady()
  let link = readCozeLink()
  if (!link?.projectId) {
    emit(true, '扣子建项目')
    const created = await createProject(briefOf(readPanel()))
    link = { projectId: created.projectId, projectUrl: created.projectUrl, previewUrl: '' }
    writeCozeLink(link)
  }
  return finishLink(link, 'start')
}

async function reviseInner(text: string): Promise<void> {
  const link = readCozeLink()
  if (!link?.projectId) {
    pushNote('还没有扣子项目。请先点「确认需求，AI 开始画原型」。')
    return
  }
  const look = previewOnly(text)
  emit(true, look ? '查看预览' : '发给扣子')
  if (!look) {
    const sent = await runCli(
      ['code', 'message', 'send', `${text}\n${craftRules(readPanel())}`, '--project-id', link.projectId, '--format', 'json'],
      360_000,
      false
    )
    if (!sent.timedOut && sent.code) {
      throw new Error(clipJoin('扣子没有收下这句话。', sent.stderr || sent.stdout))
    }
  }
  await finishLink(link, look ? 'look' : 'edit')
}

async function finishLink(link: CozeLink, kind: 'start' | 'edit' | 'look'): Promise<{ panel: NeedPanelState; html: string }> {
  const outcome = await waitReady(link.projectId, (step) => emit(true, step))
  const previewUrl = (await previewUrlOf(link.projectId, link.projectUrl).catch(() => '')) || link.previewUrl
  const shownAt = kind === 'look' && link.shownAt ? link.shownAt : Date.now()
  const next = { projectId: link.projectId, projectUrl: link.projectUrl, previewUrl, shownAt }
  writeCozeLink(next)
  let frame = ''
  if (next.previewUrl) {
    try {
      frame = await prepareCozePreview(next.previewUrl, shownAt, kind !== 'look')
    } catch {
      frame = ''
    }
  }
  const html = shellHtml(next, readPanel().brand, frame)
  writePrototypeHtml(html)
  emit(false, outcome === 'timeout' ? '还在生成' : '预览好了', html)
  pushNote(kind === 'start' ? startNote(next, outcome) : editNote(next, outcome, kind === 'look'))
  return { panel: readPanel(), html }
}

async function assertReady(): Promise<void> {
  await cozeLauncher()
  const run = await runCli(['auth', 'status', '--format', 'json'], 20_000, true)
  const raw = `${run.stdout}\n${run.stderr}`
  if (/not recognized|不是内部或外部|ENOENT|cannot find module/i.test(raw)) throw new Error(INSTALL_HINT)
  if (run.timedOut) throw new Error('扣子登录状态没有查到。请在命令行执行 coze auth status ，确认已经登录后再试。')
  if (!isLoggedIn(jsonObjects(raw), raw)) throw new Error(LOGIN_HINT)
}

async function createProject(message: string): Promise<{ projectId: string; projectUrl: string }> {
  const run = await runCli(
    ['code', 'project', 'create', '--message', message, '--type', 'web', '--create-source', 'agent_cli', '--format', 'json'],
    90_000,
    true
  )
  if (run.timedOut) throw new Error('扣子建项目超时，没有新建第二个。请确认本机已登录后再试。')
  const objects = jsonObjects(`${run.stdout}\n${run.stderr}`)
  const projectId = objects.map(pickId).find(Boolean) || ''
  const projectUrl = objects.map((obj) => httpUrl(pickString(obj, ['project_url', 'projectUrl']))).find(Boolean) || ''
  if (!projectId) throw new Error(clipJoin('扣子没有返回项目编号。', run.stderr || run.stdout))
  return { projectId, projectUrl }
}

async function waitReady(projectId: string, onStep: (step: string) => void): Promise<'done' | 'timeout'> {
  let cliErrors = 0
  for (let i = 0; i < 12; i += 1) {
    onStep(i === 0 ? '扣子正在做网页' : `扣子还在做（${i + 1}/12）`)
    const snap = await projectStatus(projectId)
    if (snap.state === 'done') return 'done'
    if (snap.state === 'failed') throw new Error(snap.detail || '扣子这一次没有做完')
    if (snap.state === 'error') {
      cliErrors += 1
      if (cliErrors >= 3) throw new Error(snap.detail || '扣子状态没有查到')
    } else {
      cliErrors = 0
    }
    if (i < 11) await sleep(30_000)
  }
  return 'timeout'
}

async function projectStatus(projectId: string): Promise<Snap> {
  const run = await runCli(['code', 'message', 'status', '--project-id', projectId, '--format', 'json'], 45_000, true)
  if (run.timedOut) return { state: 'error', detail: '扣子状态查询超时' }
  const objects = jsonObjects(`${run.stdout}\n${run.stderr}`)
  const status = objects.map((obj) => pickString(obj, ['status', 'state']).toLowerCase()).find(Boolean) || ''
  if (DONE.has(status)) return { state: 'done', detail: '' }
  if (FAIL.has(status)) return { state: 'failed', detail: objects.map(pickDetail).find(Boolean) || '扣子这一次没有做完' }
  if (run.code && !status) return { state: 'error', detail: safeClip(run.stderr || run.stdout) || '扣子状态没有查到' }
  return { state: 'running', detail: '' }
}

async function previewUrlOf(projectId: string, projectUrl: string): Promise<string> {
  let run = await runCli(['code', 'preview', projectId, '--format', 'json'], 60_000, true)
  if (run.code && /unknown|unexpected|flag/i.test(`${run.stderr}\n${run.stdout}`)) {
    run = await runCli(['code', 'preview', projectId], 60_000, true)
  }
  return pickPreview(`${run.stdout}\n${run.stderr}`, projectUrl)
}

function previewOnly(text: string): boolean {
  const compact = text.replace(/\s/g, '')
  return /^(看看预览|看一下预览|预览好了吗|预览好了没|好了没|好了没有|看看好了没|刷新预览)$/.test(compact)
}

function craftRules(panel: NeedPanelState): string {
  const lines = [
    '配图用真实拍摄的照片。不要扁平插画，不要日历、时钟、手机、对勾这类图标拼成的示意图。',
    '手机端导航展开时浮在页面上，不占位，不把下面的正文往下推。',
    '不要写返回顶部，程序会在右下角加一颗。',
    '栏目页、列表页不能排成纯文字流水账。',
    '列表每一条都要有真实照片、标题和一句摘要。同一列表只用一种排法：上图下文，或左图右文。同排卡片顶部对齐。',
    '日期、分类用小号字，不能比标题显眼。',
    '栏目标题和一句说明放在列表上面。',
    '顶栏里的行动按钮只放一颗，例如申请试用不要出现两次。'
  ]
  if (panel.pages.some((page) => /搜索/.test(page.name))) lines.push('顶栏导航右侧放一个搜索框，只放一个。搜索结果页不要写进导航。')
  if (panel.wechatMode === 'none') lines.push('不要微信客服按钮。')
  else lines.push('不要自己写右下角微信按钮。程序会加在返回顶部上面，点开是二维码。')
  return lines.join('\n')
}

export function protoTaskText(panel: NeedPanelState): string {
  return briefOf(panel)
}

function briefOf(panel: NeedPanelState): string {
  const lines = [
    '请做企业官网，类型是网页应用。不要部署上线。',
    '导航和按钮要能点。联系方式只用下面写了的。需求没写的按钮不要发明去向。弹窗只做下面写明的那一个。',
    craftRules(panel),
    panel.brand ? `品牌：${panel.brand}` : '',
    panel.industry ? `行业：${panel.industry}` : '',
    panel.purpose ? `用途：${panel.purpose}` : '',
    audienceText(panel.audience) ? `受众：${audienceText(panel.audience)}` : '',
    panel.slogan ? `口号：${panel.slogan}` : '',
    panel.heroStyle === 'hero' ? '首屏：左边文字，右边图片。' : '',
    panel.heroStyle === 'banner' ? '首屏：整屏大图。字不要压在图上。' : '',
    panel.columns.length ? `栏目：\n${columnLines(panel.columns).join('\n')}` : '',
    panel.pages.length
      ? `页面：\n${panel.pages.map((page) => `- ${page.name}${page.kind ? `（${page.kind}）` : ''}${page.brief ? `：${page.brief}` : ''}`).join('\n')}`
      : '',
    panel.colors.length ? `颜色：${panel.colors.map((item) => `${item.label} ${item.color}`).join('，')}` : '',
    panel.must.length ? `要：${panel.must.join('；')}` : '',
    panel.mustNot.length ? `不要：${panel.mustNot.join('；')}` : '',
    panel.phone ? `电话：${panel.phone}` : '',
    panel.address ? `地址：${panel.address}` : '',
    panel.hours ? `时间：${panel.hours}` : '',
    panel.email ? `邮箱：${panel.email}` : '',
    panel.icp ? `备案号：${panel.icp}` : '',
    panel.logo ? '用户有品牌标志，页眉放标志。' : '',
    panel.reference ? `参考说明：${panel.reference}` : '',
    panel.notes ? `备注：${panel.notes}` : ''
  ]
  return lines.filter(Boolean).join('\n').slice(0, 8000)
}

function columnLines(columns: PanelColumn[], depth = 0): string[] {
  const lines: string[] = []
  for (const column of columns) {
    lines.push(`${'  '.repeat(depth)}- ${column.name}`)
    if (column.children?.length) lines.push(...columnLines(column.children, depth + 1))
  }
  return lines
}

function audienceText(value: NeedPanelState['audience']): string {
  if (value === 'b') return '企业客户'
  if (value === 'c') return '个人客户'
  if (value === 'both') return '企业和个人都有'
  return ''
}

function startNote(link: CozeLink, outcome: 'done' | 'timeout'): string {
  if (outcome === 'timeout') {
    return `扣子还在做，没有新建第二个项目。${linkLine(link)}过一会儿在这里发「看看预览」。`
  }
  if (!link.previewUrl) return `项目已经交给扣子，预览地址还没出来。${linkLine(link)}过一会儿发「看看预览」。`
  return `扣子预览好了，右边就是这一版。要改直接在这里说，改的是同一个项目。${linkLine(link)}`
}

function editNote(link: CozeLink, outcome: 'done' | 'timeout', look: boolean): string {
  if (outcome === 'timeout') return `扣子还在做。${linkLine(link)}过一会儿再发「看看预览」。`
  if (look) return link.previewUrl ? `预览更新到右边了。${linkLine(link)}` : `预览地址还没出来。${linkLine(link)}`
  return link.previewUrl ? `这句话已经交给扣子，右边的预览已更新。${linkLine(link)}` : `这句话已经交给扣子，预览地址还没出来。${linkLine(link)}`
}

function linkLine(link: CozeLink): string {
  const parts = [link.projectUrl ? `项目页：${link.projectUrl}` : `项目编号：${link.projectId}`]
  if (link.previewUrl) parts.push(`预览：${link.previewUrl}`)
  return parts.join('\n')
}

/** 再次打开原型时，先把已经有的预览放出来。扣子预览机如果停了，在后台重新打开，不挡住右边。 */
export async function resumeCozePreviewFrame(): Promise<void> {
  const link = readCozeLink()
  if (!link?.previewUrl || !link.projectId) return
  const shownAt = link.shownAt || Date.now()
  if (!link.shownAt) writeCozeLink({ ...link, shownAt })
  let frame = ''
  try {
    frame = await prepareCozePreview(link.previewUrl, shownAt, false)
  } catch {
    frame = ''
  }
  const html = readPrototypeHtml()
  const shell = shellHtml({ ...link, shownAt }, readPanel().brand, frame || link.previewUrl)
  const missing = !html.includes('jz-coze-preview')
  const oldHint = html.includes('如果下面空白')
  const wrongFrame = Boolean(frame) && !html.includes(frame)
  if (missing || oldHint || wrongFrame) writePrototypeHtml(shell)
  void wakeCozePreviewIfDown({ ...link, shownAt })
}

onCozePreviewTurnLocal(() => {
  const link = readCozeLink()
  const frame = cozePreviewFrame()
  if (!link?.previewUrl || !frame) return
  const html = shellHtml(link, readPanel().brand, frame)
  writePrototypeHtml(html)
  emit(false, '', html)
})

async function wakeCozePreviewIfDown(link: CozeLink): Promise<void> {
  if (!cozePreviewStillLive(link.shownAt || 0)) return
  if (await previewReachable(link.previewUrl)) return
  const woken = await previewUrlOf(link.projectId, link.projectUrl).catch(() => '')
  if (!woken || !cozePreviewStillLive(link.shownAt || 0)) return
  writeCozeLink({ ...link, previewUrl: woken })
  const until = Date.now() + 45_000
  while (Date.now() < until && !(await previewReachable(woken))) await sleep(3000)
  try {
    await prepareCozePreview(woken, link.shownAt || Date.now(), false)
  } catch {
    /* 这一轮仍用已经打开的预览 */
  }
}

async function previewReachable(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(12_000) })
    if (!res.ok) return false
    const head = (await res.text()).slice(0, 400)
    return !head.includes('instance_not_found') && !head.includes('Service Unavailable')
  } catch {
    return false
  }
}

function shellHtml(link: CozeLink, brand: string, frameUrl = ''): string {
  const title = esc(brand.trim() || '原型预览')
  const preview = httpUrl(frameUrl || link.previewUrl)
  const frame = preview
    ? `<iframe src="${esc(bust(preview))}" title="扣子预览"></iframe>`
    : '<p class="wait">预览地址还没出来。地址写在左侧对话里，可以复制到浏览器打开。</p>'
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${title}</title>
<style>
html,body{margin:0;height:100%;background:#fff}
.site-header{display:none}
.stage{height:100%}
iframe{width:100%;height:100%;border:0;background:#fff}
.wait{margin:24px 16px;font-size:14px;line-height:1.7;font-family:"PingFang SC","Microsoft YaHei",sans-serif}
</style>
</head>
<body>
<!-- jz-coze-preview -->
<header class="site-header" hidden></header>
<main class="stage">${frame}</main>
<footer class="footer" hidden></footer>
</body>
</html>`
}

function bust(url: string): string {
  const stamp = String(Date.now())
  return url.includes('#') ? `${url}&jz=${stamp}` : `${url}#jz=${stamp}`
}

function emit(coding: boolean, step: string, html = ''): void {
  emitProtoWork({
    pages: [{ name: '首页', state: html ? 'shown' : coding ? 'writing' : 'wait' }],
    images: [],
    coding,
    step,
    ...(html ? { page: { name: '首页', html } } : {})
  })
}

function pushNote(text: string): void {
  const message: ChatMsg = { id: nextMessageId(readMessages('proto')), role: 'ai', text }
  appendMessages('proto', [message])
  getMainWindow()?.webContents.send('jz:build:chatPush', { phase: 'proto' as const, message })
}

async function cozeLauncher(): Promise<Launcher> {
  if (launcherCache && fs.existsSync(launcherCache.node) && fs.existsSync(launcherCache.script)) return launcherCache
  const script = await findCliScript()
  if (!script) throw new Error(INSTALL_HINT)
  const node = await findNode()
  if (!node) throw new Error(NODE_HINT)
  launcherCache = { node, script }
  return launcherCache
}

async function findCliScript(): Promise<string> {
  const dirs: string[] = []
  const appData = process.env.APPDATA || ''
  if (appData) dirs.push(path.join(appData, 'npm', 'node_modules', '@coze', 'cli'))
  const prefix = await npmPrefix()
  if (prefix) dirs.push(path.join(prefix, 'node_modules', '@coze', 'cli'))
  for (const dir of dirs) {
    const script = scriptFromPackage(dir)
    if (script) return script
  }
  const shims = [
    appData ? path.join(appData, 'npm', 'coze.cmd') : '',
    prefix ? path.join(prefix, 'coze.cmd') : ''
  ].filter(Boolean)
  for (const shim of shims) {
    const script = scriptFromShim(shim)
    if (script) return script
  }
  return ''
}

function scriptFromPackage(dir: string): string {
  const pkgPath = path.join(dir, 'package.json')
  if (!fs.existsSync(pkgPath)) return ''
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { bin?: string | Record<string, string> }
    const rel = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.coze || ''
    if (!rel) return ''
    const script = path.resolve(dir, rel)
    return fs.existsSync(script) ? script : ''
  } catch {
    return ''
  }
}

function scriptFromShim(shimPath: string): string {
  if (!fs.existsSync(shimPath)) return ''
  const text = fs.readFileSync(shimPath, 'utf8')
  const abs = text.match(/[A-Za-z]:\\[^"\r\n]+?@coze\\cli\\[^"\r\n]+?\.m?js/i)
  if (abs && fs.existsSync(abs[0])) return abs[0]
  const rel = text.match(/%~dp0\\?([^"\r\n]+?\.m?js)/i)
  if (!rel) return ''
  const full = path.join(path.dirname(shimPath), rel[1])
  return fs.existsSync(full) ? full : ''
}

async function findNode(): Promise<string> {
  const name = process.platform === 'win32' ? 'node.exe' : 'node'
  const found = await commandPaths(name)
  return found.find((item) => fs.existsSync(item) && !/electron|cursor/i.test(item)) || ''
}

async function npmPrefix(): Promise<string> {
  try {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm', 'prefix', '-g'], {
        windowsHide: true,
        timeout: 20_000
      })
      return String(stdout).trim().split(/\r?\n/).filter(Boolean).pop() || ''
    }
    const { stdout } = await execFileAsync('npm', ['prefix', '-g'], { windowsHide: true, timeout: 20_000 })
    return String(stdout).trim()
  } catch {
    return ''
  }
}

async function commandPaths(name: string): Promise<string[]> {
  try {
    const command = process.platform === 'win32' ? 'where.exe' : 'which'
    const { stdout } = await execFileAsync(command, [name], { windowsHide: true, timeout: 8_000 })
    return String(stdout)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

function runCli(args: string[], timeoutMs: number, killOnTimeout: boolean): Promise<RunResult> {
  return cozeLauncher().then(
    (launcher) =>
      new Promise((resolve, reject) => {
        const child: ChildProcess = spawn(launcher.node, [launcher.script, ...args], {
          windowsHide: true,
          shell: false,
          env: cliEnv()
        })
        let stdout = ''
        let stderr = ''
        let settled = false
        const take = (chunk: Buffer, target: 'out' | 'err') => {
          const text = chunk.toString('utf8')
          if (target === 'out') stdout = (stdout + text).slice(-1_500_000)
          else stderr = (stderr + text).slice(-200_000)
        }
        child.stdout?.on('data', (chunk: Buffer) => take(chunk, 'out'))
        child.stderr?.on('data', (chunk: Buffer) => take(chunk, 'err'))
        const settle = (result: RunResult) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          resolve(result)
        }
        const timer = setTimeout(() => {
          if (killOnTimeout) child.kill()
          else child.unref()
          settle({ code: null, stdout, stderr, timedOut: true })
        }, timeoutMs)
        child.on('error', (error) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          reject(error)
        })
        child.on('close', (code) => settle({ code, stdout, stderr, timedOut: false }))
      })
  )
}

function cliEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, COZE_CLI_NO_SKILL_NOTIFIER: '1', COZE_CLI_NO_UPDATE_NOTIFIER: '1' }
  delete env.ELECTRON_RUN_AS_NODE
  return env
}

function jsonObjects(raw: string): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = []
  const push = (value: unknown) => {
    const row = asRecord(value)
    if (row) found.push(row)
  }
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('_notice')) continue
    const start = trimmed.indexOf('{')
    if (start < 0) continue
    try {
      push(JSON.parse(trimmed.slice(start)))
    } catch {
      /* 一行里夹了说明，跳过 */
    }
  }
  if (!found.length) {
    const start = raw.indexOf('{')
    const end = raw.lastIndexOf('}')
    if (start >= 0 && end > start) {
      try {
        push(JSON.parse(raw.slice(start, end + 1)))
      } catch {
        /* 不是一段 JSON */
      }
    }
  }
  return found
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function pickString(obj: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = obj[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  for (const nest of ['data', 'result', 'project']) {
    const child = asRecord(obj[nest])
    if (!child) continue
    for (const key of keys) {
      const value = child[key]
      if (typeof value === 'string' && value.trim()) return value.trim()
    }
  }
  return ''
}

function pickId(obj: Record<string, unknown>): string {
  return pickString(obj, ['project_id', 'projectId'])
}

function pickDetail(obj: Record<string, unknown>): string {
  return safeClip(pickString(obj, ['message', 'msg', 'error', 'answer', 'reason']))
}

function pickPreview(raw: string, projectUrl: string): string {
  const objects = jsonObjects(raw)
  const named = objects.map((obj) => httpUrl(pickString(obj, ['preview_url', 'previewUrl']))).find(Boolean) || ''
  if (named && named !== projectUrl) return named
  const urls = [...raw.matchAll(/https?:\/\/[^\s"'<>]+/g)]
    .map((item) => httpUrl(item[0].replace(/[),.;]+$/, '')))
    .filter((url) => url && url !== projectUrl && !/docs\.coze\.cn/i.test(url))
  return urls.find((url) => /preview/i.test(url)) || urls[0] || ''
}

function isLoggedIn(objects: Record<string, unknown>[], raw: string): boolean {
  for (const obj of objects) {
    const data = asRecord(obj.data) || obj
    if (data.logged_in === true || data.loggedIn === true) return true
    if ((typeof data.user_id === 'string' && data.user_id.trim()) || (typeof data.userId === 'string' && data.userId.trim())) return true
    if (data.logged_in === false || data.loggedIn === false) return false
    const status = String(data.status || '').toLowerCase()
    if (status === 'logged_in' || status === 'authorized') return true
    if (status === 'logged_out' || status === 'unauthorized') return false
  }
  if (/"logged_in"\s*:\s*true/i.test(raw) || /"loggedIn"\s*:\s*true/.test(raw)) return true
  return false
}

function httpUrl(value: string): string {
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
    for (const key of [...url.searchParams.keys()]) {
      if (/token|key|secret|password/i.test(key)) url.searchParams.delete(key)
    }
    return url.toString()
  } catch {
    return ''
  }
}

function safeClip(raw: string): string {
  const text = raw
    .replace(/_notice[^\n]*/g, '')
    .replace(/("?(?:access_)?token"?\s*:\s*")[^"]*"/gi, '$1已隐藏"')
    .replace(/\b(?:pat_|czs_|cztei_|sat_)[A-Za-z0-9._\-]+/g, '已隐藏')
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer 已隐藏')
    .trim()
  const line = text.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)[0] || ''
  return line.slice(0, 180)
}

function clipJoin(prefix: string, raw: string): string {
  const detail = safeClip(raw)
  return detail ? `${prefix}${detail}` : prefix
}

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
