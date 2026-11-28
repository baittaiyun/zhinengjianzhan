import { execFile } from 'child_process'
import fs from 'fs'
import http from 'http'
import https from 'https'
import os from 'os'
import path from 'path'
import { promisify } from 'util'
import { app } from 'electron'
import { ENV_DRIVES, type CoreEnvId, type EnvDrive, type EnvDriveInfo, type EnvInstallProgress } from './types'
import { setStoredEnvPath } from './store'
import { invalidateEnvDetect } from './detect'

const execFileAsync = promisify(execFile)

type Pack = {
  url: string
  file: string
  folder: string
  name: string
  kind: 'exe' | 'zip'
}

function useBtSpeedEdition(): boolean {
  const [major, minor] = os.release().split('.').map((n) => Number(n) || 0)
  if (major >= 10) return true
  return major === 6 && minor >= 2
}

function packageOf(id: CoreEnvId): Pack {
  if (id === 'xp') {
    return {
      url: 'https://public.xp.cn/upgrades/phpStudy_64.zip',
      file: 'phpStudy_64.zip',
      folder: 'phpstudy_pro',
      name: '小皮面板',
      kind: 'zip'
    }
  }
  if (useBtSpeedEdition()) {
    return {
      url: 'https://download.bt.cn/win/panel/go/BtSoft.exe',
      file: 'BtSoft.exe',
      folder: 'BtSoft',
      name: '宝塔 Windows 极速版',
      kind: 'exe'
    }
  }
  return {
    url: 'https://download.bt.cn/win/panel/BtSoft.zip',
    file: 'BtSoft.zip',
    folder: 'BtSoft',
    name: '宝塔 Windows 面板（Win7/2008）',
    kind: 'zip'
  }
}

const ALLOW_HOSTS = new Set(['download.bt.cn', 'public.xp.cn'])

export type InstallProgressFn = (payload: EnvInstallProgress) => void

function formatFree(bytes: number): string {
  if (bytes <= 0) return ''
  const gb = bytes / 1024 / 1024 / 1024
  return gb >= 10 ? `${Math.round(gb)} GB 可用` : `${gb.toFixed(1)} GB 可用`
}

export function listInstallDrives(): EnvDriveInfo[] {
  const letters: EnvDrive[] = ENV_DRIVES
  return letters.map((letter) => {
    const root = `${letter}:\\`
    let ready = false
    let freeBytes = 0
    try {
      ready = fs.existsSync(root)
      if (ready) {
        try {
          const stat = fs.statfsSync(root)
          freeBytes = Number(stat.bavail) * Number(stat.bsize)
        } catch {
          /* 盘在，只是读不到剩余空间 */
        }
      }
    } catch {
      ready = false
    }
    return {
      letter,
      root,
      ready,
      recommended: letter === 'D' && ready,
      freeBytes,
      freeLabel: ready ? formatFree(freeBytes) : '未找到此盘'
    }
  })
}

export function resolveInstallDir(id: CoreEnvId, drive: EnvDrive): string {
  if (drive !== 'C' && drive !== 'D' && drive !== 'E') throw new Error('请选择 C、D 或 E 盘')
  const root = `${drive}:\\`
  if (!fs.existsSync(root)) throw new Error(`${drive} 盘不存在`)
  return path.join(root, packageOf(id).folder)
}

function assertOfficialUrl(url: string): URL {
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:' || !ALLOW_HOSTS.has(parsed.hostname)) {
    throw new Error('只允许从官网地址下载安装包')
  }
  return parsed
}

function downloadFile(url: string, dest: string, onBytes: (got: number, total: number) => void): Promise<void> {
  const parsed = assertOfficialUrl(url)
  return new Promise((resolve, reject) => {
    const getter = parsed.protocol === 'https:' ? https.get : http.get
    const req = getter(parsed, { timeout: 60000 }, (res) => {
      const loc = res.headers.location
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && loc) {
        res.resume()
        const next = new URL(loc, parsed)
        if (next.protocol !== 'https:' || !ALLOW_HOSTS.has(next.hostname)) {
          reject(new Error('官网跳转到了非官方地址，已中止'))
          return
        }
        downloadFile(next.toString(), dest, onBytes).then(resolve, reject)
        return
      }
      if (!res.statusCode || res.statusCode >= 400) {
        reject(new Error(`下载失败 HTTP ${res.statusCode || '?'}`))
        return
      }
      const total = Number(res.headers['content-length'] || 0)
      let got = 0
      const out = fs.createWriteStream(dest)
      res.on('data', (chunk: Buffer) => {
        got += chunk.length
        onBytes(got, total)
      })
      res.pipe(out)
      out.on('finish', () => out.close(() => resolve()))
      out.on('error', reject)
    })
    req.on('error', reject)
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('下载超时'))
    })
  })
}

async function unzip(zipFile: string, dest: string): Promise<void> {
  fs.mkdirSync(dest, { recursive: true })
  await execFileAsync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `Expand-Archive -LiteralPath '${zipFile.replace(/'/g, "''")}' -DestinationPath '${dest.replace(/'/g, "''")}' -Force`
    ],
    { timeout: 180000, windowsHide: true }
  )
}

function findSetupExe(root: string): string | null {
  const allow = [/btsoft\.exe$/i, /phpstudy.*\.exe$/i]
  const stack = [root]
  while (stack.length) {
    const dir = stack.pop() as string
    let names: string[] = []
    try {
      names = fs.readdirSync(dir)
    } catch {
      continue
    }
    for (const name of names) {
      const full = path.join(dir, name)
      let stat
      try {
        stat = fs.statSync(full)
      } catch {
        continue
      }
      if (stat.isDirectory()) {
        if (path.relative(root, full).split(path.sep).length < 3) stack.push(full)
        continue
      }
      if (allow.some((re) => re.test(name))) return full
    }
  }
  return null
}

export async function downloadAndInstall(
  id: CoreEnvId,
  installDir: string,
  onProgress: InstallProgressFn
): Promise<{ installDir: string; setup: string }> {
  if (process.platform !== 'win32') throw new Error('目前只支持在 Windows 上下载安装')
  if (id !== 'bt' && id !== 'xp') throw new Error('未知环境')
  const pack = packageOf(id)
  const work = path.join(app.getPath('temp'), 'jianzhan-zhiniao-2-env', id)
  fs.mkdirSync(work, { recursive: true })
  const saved = path.join(work, pack.file)

  onProgress({
    id,
    phase: 'download',
    percent: 0,
    message: `本机 ${os.release()}，正在下载${pack.name}…`
  })
  await downloadFile(pack.url, saved, (got, total) => {
    const percent = total > 0 ? Math.min(90, Math.round((got / total) * 80)) : 10
    onProgress({
      id,
      phase: 'download',
      percent,
      message: total > 0 ? `下载中 ${Math.round(got / 1024 / 1024)} / ${Math.round(total / 1024 / 1024)} MB` : '下载中…'
    })
  })

  let setup = saved
  if (pack.kind === 'zip') {
    const unpacked = path.join(work, 'unpacked')
    onProgress({ id, phase: 'extract', percent: 85, message: '正在解压安装包…' })
    if (fs.existsSync(unpacked)) fs.rmSync(unpacked, { recursive: true, force: true })
    await unzip(saved, unpacked)
    const found = findSetupExe(unpacked)
    if (!found) throw new Error('安装包里没有找到官方安装程序')
    setup = found
  }

  setStoredEnvPath(id, installDir)
  invalidateEnvDetect()

  onProgress({ id, phase: 'launch', percent: 95, message: '已打开官方安装程序，请在其中确认刚才选的目录' })
  const child = execFile(setup, [`/DIR=${installDir}`, `/D=${installDir}`], { windowsHide: false }, () => undefined)
  child.unref()
  onProgress({ id, phase: 'done', percent: 100, message: '安装程序已启动，装完后点重新检测' })
  return { installDir, setup }
}
