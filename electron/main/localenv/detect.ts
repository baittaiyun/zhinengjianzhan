import { execFile } from 'child_process'
import fs from 'fs'
import path from 'path'
import { Worker } from 'worker_threads'
import { promisify } from 'util'
import type { CoreEnvId, EnvDetectResult, EnvItem } from './types'
import {
  clearScanned,
  clearStoredEnvPath,
  getScannedAt,
  getSelectedEnv,
  getStoredEnvPath,
  markScanned,
  setSelectedEnv,
  setStoredEnvPath
} from './store'

const execFileAsync = promisify(execFile)

const INSTALL_URL: Record<CoreEnvId, string> = {
  bt:
    process.platform === 'win32'
      ? 'https://www.bt.cn/download/windows.html'
      : 'https://www.bt.cn/new/download.html',
  xp: 'https://www.xp.cn/'
}

const BT_PROCESS = ['btsoft.exe', 'bt.exe', 'btpanel.exe']
const XP_PROCESS = ['phpstudy_pro.exe', 'phpstudy.exe', 'xiaopi.exe']

const PROBE_MS = 3000

const BT_MARKERS = [
  'BtSoft.exe',
  'btPanel.exe',
  'panel\\BT-Panel',
  'panel\\data\\port.pl',
  'panel\\class',
  'nginx',
  'panel\\BTPanel'
]
const XP_MARKERS = [
  'COM\\phpstudy_pro.exe',
  'phpstudy_pro.exe',
  'phpStudy.exe',
  'Extensions',
  'PHPTutorial'
]

/** 后台线程里查一个盘上的候选目录。主进程到点就杀掉线程，不在主进程里同步扫盘。 */
const SCAN_WORKER = `
const { parentPort, workerData } = require('worker_threads')
const fs = require('fs')
const path = require('path')
function exists(p) {
  try { fs.accessSync(p); return true } catch (e) { return false }
}
function installed(dir, rels) {
  if (!dir || !exists(dir)) return false
  for (const rel of rels) {
    if (exists(path.join(dir, rel))) return true
  }
  return false
}
function pick(cands, rels, checked) {
  for (const item of cands) {
    checked.push(item)
    if (!exists(item)) continue
    if (installed(item, rels)) return item
    const parent = path.dirname(item)
    if (parent && parent !== item) {
      checked.push(parent)
      if (installed(parent, rels)) return parent
    }
  }
  return null
}
const checked = []
const bt = pick(workerData.bt || [], workerData.btRels || [], checked)
const xp = pick(workerData.xp || [], workerData.xpRels || [], checked)
parentPort.postMessage({ bt: bt, xp: xp, checked: checked })
`

type ProbeHit = 'ok' | 'missing' | 'timeout'

function probe(target: string): Promise<ProbeHit> {
  return new Promise((resolve) => {
    let settled = false
    const finish = (hit: ProbeHit) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(hit)
    }
    const timer = setTimeout(() => finish('timeout'), PROBE_MS)
    fs.promises.access(target).then(
      () => finish('ok'),
      () => finish('missing')
    )
  })
}

function exists(target: string): boolean {
  try {
    return fs.existsSync(target)
  } catch {
    return false
  }
}

function firstExisting(candidates: string[]): string | null {
  for (const item of candidates) {
    if (exists(item)) return item
  }
  return null
}

/** 记下的目录是否还装着。超时不当成已卸载，避免休眠盘被清掉。 */
async function confirmInstalled(dir: string, markers: string[]): Promise<'yes' | 'no' | 'unknown'> {
  const dirHit = await probe(dir)
  if (dirHit === 'timeout') {
    console.log(`[env] 确认目录超时，不当成已卸载 ${dir}`)
    return 'unknown'
  }
  if (dirHit === 'missing') return 'no'
  for (const rel of markers) {
    const hit = await probe(path.join(dir, rel))
    if (hit === 'ok') return 'yes'
    if (hit === 'timeout') {
      console.log(`[env] 确认目录超时，不当成已卸载 ${dir}`)
      return 'unknown'
    }
  }
  return 'no'
}

type Remembered = { path: string | null; installed: boolean; scan: boolean }

async function rememberInstall(id: CoreEnvId, markers: string[]): Promise<Remembered> {
  const stored = getStoredEnvPath(id)
  if (stored) {
    const verdict = await confirmInstalled(stored, markers)
    if (verdict === 'yes') {
      console.log(`[env] 确认记下的目录 ${stored}`)
      return { path: stored, installed: true, scan: false }
    }
    if (verdict === 'unknown') return { path: null, installed: false, scan: false }
    clearStoredEnvPath(id)
    console.log(`[env] ${stored} 已经不在，标成未安装，不自动扫盘`)
    return { path: null, installed: false, scan: false }
  }
  if (getScannedAt()) return { path: null, installed: false, scan: false }
  return { path: null, installed: false, scan: true }
}

async function listDriveRoots(): Promise<string[]> {
  if (process.platform !== 'win32') {
    const hit = await probe('/')
    if (hit === 'timeout') console.log('[env] / 超过 3 秒没有响应，跳过')
    return hit === 'ok' ? ['/'] : []
  }
  const roots: string[] = []
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const root = `${letter}:\\`
    const hit = await probe(root)
    if (hit === 'ok') roots.push(root)
    else if (hit === 'timeout') console.log(`[env] ${root} 超过 3 秒没有响应，跳过`)
  }
  return roots
}

function driveCandidates(root: string): { bt: string[]; xp: string[] } {
  const bt = [
    path.join(root, 'BtSoft'),
    path.join(root, 'BtSoft', 'panel'),
    path.join(root, 'www', 'server', 'panel')
  ]
  const xp = [
    path.join(root, 'phpstudy_pro'),
    path.join(root, 'phpStudy'),
    path.join(root, 'phpstudy'),
    path.join(root, 'xp.cn')
  ]
  if (root === '/') {
    bt.push('/www/server/panel', '/www/server/panel/BT-Panel')
  }
  return { bt, xp }
}

function scanDrive(root: string): Promise<{ bt: string | null; xp: string | null; checked: string[] }> {
  const empty = { bt: null, xp: null, checked: [] as string[] }
  return new Promise((resolve) => {
    let settled = false
    const finish = (value: { bt: string | null; xp: string | null; checked: string[] }) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(value)
    }
    const cands = driveCandidates(root)
    const worker = new Worker(SCAN_WORKER, {
      eval: true,
      workerData: { bt: cands.bt, xp: cands.xp, btRels: BT_MARKERS, xpRels: XP_MARKERS }
    })
    const timer = setTimeout(() => {
      console.log(`[env] ${root} 超过 3 秒没有响应，跳过`)
      void worker.terminate()
      finish(empty)
    }, PROBE_MS)
    worker.once('message', (msg: { bt?: string | null; xp?: string | null; checked?: string[] }) => {
      void worker.terminate()
      finish({
        bt: msg?.bt || null,
        xp: msg?.xp || null,
        checked: Array.isArray(msg?.checked) ? msg.checked : []
      })
    })
    worker.once('error', (err: Error) => {
      console.log(`[env] 扫盘失败 ${root} ${err.message}`)
      void worker.terminate()
      finish(empty)
    })
  })
}

async function scanAllDrives(): Promise<{ bt: string | null; xp: string | null; checked: string[] }> {
  const roots = await listDriveRoots()
  console.log(`[env] 全盘扫描开始 ${roots.join(' ') || '没有可扫的盘'}`)
  let bt: string | null = null
  let xp: string | null = null
  const checked: string[] = []
  for (const root of roots) {
    const found = await scanDrive(root)
    checked.push(...found.checked)
    if (!bt && found.bt) bt = found.bt
    if (!xp && found.xp) xp = found.xp
  }
  console.log(`[env] 全盘扫描结束，检查了 ${checked.length} 个路径`)
  if (checked.length) console.log(`[env] 扫过的路径 ${checked.join(' | ')}`)
  return { bt, xp, checked }
}

function readBtPanelUrl(installPath: string | null): string | null {
  if (!installPath) return null
  const files = [
    path.join(installPath, 'panel', 'data', 'port.pl'),
    path.join(installPath, 'data', 'port.pl')
  ]
  for (const file of files) {
    if (!exists(file)) continue
    try {
      const port = Number(fs.readFileSync(file, 'utf-8').trim())
      if (port > 0 && port < 65536) return `http://127.0.0.1:${port}`
    } catch {
      /* ignore */
    }
  }
  return 'http://127.0.0.1:8888'
}

function findLaunchExe(id: CoreEnvId, installPath: string | null): string | null {
  if (!installPath) return null
  if (id === 'bt') {
    return firstExisting([
      path.join(installPath, 'BtSoft.exe'),
      path.join(installPath, 'panel', 'BtSoft.exe')
    ])
  }
  return firstExisting([
    path.join(installPath, 'COM', 'phpstudy_pro.exe'),
    path.join(installPath, 'phpstudy_pro.exe'),
    path.join(installPath, 'phpStudy.exe'),
    path.join(installPath, 'phpstudy.exe')
  ])
}

let namesCache: { at: number; names: Set<string> } | null = null
const NAMES_TTL = 8000

export function invalidateEnvDetect(): void {
  namesCache = null
}

async function runningNames(): Promise<Set<string>> {
  const names = new Set<string>()
  try {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync('tasklist', ['/FO', 'CSV', '/NH'], {
        timeout: 8000,
        windowsHide: true
      })
      for (const line of stdout.split(/\r?\n/)) {
        const match = line.match(/^"([^"]+)"/)
        if (match) names.add(match[1].toLowerCase())
      }
      return names
    }
    const { stdout } = await execFileAsync('ps', ['-A', '-o', 'comm='], { timeout: 8000 })
    for (const line of stdout.split(/\r?\n/)) {
      const name = path.basename(line.trim()).toLowerCase()
      if (name) names.add(name)
    }
  } catch {
    return names
  }
  return names
}

export async function listRunningNames(force = false): Promise<Set<string>> {
  if (!force && namesCache && Date.now() - namesCache.at < NAMES_TTL) return namesCache.names
  const names = await runningNames()
  namesCache = { at: Date.now(), names }
  return names
}

function isRunning(names: Set<string>, needles: string[]): boolean {
  for (const name of names) {
    if (needles.some((item) => name === item || name.startsWith(item.replace(/\.exe$/, '')))) return true
  }
  return false
}

function buildItem(
  id: CoreEnvId,
  name: string,
  installPath: string | null,
  running: boolean,
  extra: Partial<EnvItem>
): EnvItem {
  const installed = Boolean(installPath)
  return {
    id,
    name,
    installed,
    running,
    selected: false,
    installPath,
    panelUrl: extra.panelUrl || null,
    launchPath: findLaunchExe(id, installPath),
    installUrl: INSTALL_URL[id],
    hint: installed
      ? running
        ? '已安装，面板进程在运行'
        : '已安装，当前未检测到运行中的进程'
      : extra.hint || '本机未检测到安装目录，需要先安装'
  }
}

/**
 * 安装目录以 environment.json 为准，不放内存缓存。
 * force=false：有记下的目录就只确认，没扫过才全盘扫一次。
 * force=true：清掉扫过标记和记下的目录，再全盘扫一次。只有本地环境页「重新检测」会传 true。
 */
export async function detectEnvironments(force = false): Promise<EnvDetectResult> {
  if (force) {
    clearScanned()
    clearStoredEnvPath('bt')
    clearStoredEnvPath('xp')
  }
  const processes = await listRunningNames(false)
  let bt = await rememberInstall('bt', BT_MARKERS)
  let xp = await rememberInstall('xp', XP_MARKERS)
  if (bt.scan || xp.scan) {
    const found = await scanAllDrives()
    if (bt.scan && found.bt) {
      setStoredEnvPath('bt', found.bt)
      bt = { path: found.bt, installed: true, scan: false }
    }
    if (xp.scan && found.xp) {
      setStoredEnvPath('xp', found.xp)
      xp = { path: found.xp, installed: true, scan: false }
    }
    markScanned()
  }
  const btPath = bt.installed ? bt.path : null
  const xpPath = xp.installed ? xp.path : null
  const selectedId = autoPickEnv({ bt: btPath, xp: xpPath })
  const items: EnvItem[] = [
    buildItem('bt', '宝塔面板', btPath, isRunning(processes, BT_PROCESS), {
      panelUrl: readBtPanelUrl(btPath),
      hint: '未安装。Windows 10/11 会下载宝塔极速版，选 C/D/E 盘后安装。'
    }),
    buildItem('xp', '小皮面板', xpPath, isRunning(processes, XP_PROCESS), {
      hint: '未安装。小皮（phpStudy）一般在 C:\\phpstudy_pro 或 D:\\phpstudy_pro。'
    })
  ]
  for (const item of items) item.selected = item.id === selectedId && item.installed
  return { items, selectedId: items.some((item) => item.selected) ? selectedId : null }
}

/** 只用记下的目录。任何情况下都不扫盘。 */
export function autoPickEnv(paths?: { bt?: string | null; xp?: string | null }): CoreEnvId | null {
  const current = getSelectedEnv()
  if (current) return current
  const bt = paths && 'bt' in paths ? paths.bt : getStoredEnvPath('bt')
  const xp = paths && 'xp' in paths ? paths.xp : getStoredEnvPath('xp')
  const found = ([['bt', bt], ['xp', xp]] as const).filter(([, dir]) => dir)
  if (found.length !== 1) return null
  setSelectedEnv(found[0][0])
  invalidateEnvDetect()
  return found[0][0]
}

export function pickEnv(id: CoreEnvId): EnvDetectResult['selectedId'] {
  if (id !== 'bt' && id !== 'xp') return getSelectedEnv()
  setSelectedEnv(id)
  invalidateEnvDetect()
  return id
}

export function envInstallUrl(id: CoreEnvId): string {
  return INSTALL_URL[id]
}
