import { execFile, spawn } from 'child_process'
import fs from 'fs'
import https from 'https'
import path from 'path'
import { promisify } from 'util'
import { app } from 'electron'
import { readDevProgress, readLocalSite, readMessages, readPanel, writeLocalSite, type LocalSiteRecord } from '../agent/buildSession'
import { detectEnvironments } from '../localenv/detect'
import type { CoreEnvId } from '../localenv/types'
import { repairSealedWorkspace } from '../workspace/fs-safe'
import { setDevWorkspaceRoot } from '../workspace/WorkspaceStore'
import { installFastAdmin, siteAdminAccess } from './FaInstallService'

const execFileAsync = promisify(execFile)

const ZIP_URLS = ['https://www.fastadmin.net/download/full.html']
const ALLOW_HOSTS = new Set(['www.fastadmin.net', 'fastadmin.net', 'cdn.fastadmin.net'])
const REWRITE = `location ~* (runtime|application)/{
\treturn 403;
}
location / {
\tif (!-e $request_filename){
\t\trewrite  ^(.*)$  /index.php?s=$1  last;   break;
\t}
}
`
const SKIP_DIR = new Set(['vendor', 'node_modules', '.git'])

export type LocalSiteStatus = {
  ready: boolean
  hasSource: boolean
  installed: boolean
  name: string
  host: string
  root: string
  frontUrl: string
  adminUrl: string
  adminUser: string
  adminPass: string
  developed: boolean
  envName: string
  note: string
  files: string[]
}

function exists(target: string): boolean {
  try {
    return fs.existsSync(target)
  } catch {
    return false
  }
}

function emptyStatus(note = ''): LocalSiteStatus {
  return { ready: false, hasSource: false, installed: false, name: '', host: '', root: '', frontUrl: '', adminUrl: '', adminUser: '', adminPass: '', developed: false, envName: '', note, files: [] }
}

function hasSource(root: string): boolean {
  return exists(path.join(root, 'think')) && exists(path.join(root, 'application'))
}

function isInstalled(root: string): boolean {
  return exists(path.join(root, 'application', 'admin', 'command', 'Install', 'install.lock'))
}

function slugOf(display: string): string {
  const ascii = display.trim().toLowerCase().replace(/[^a-z0-9]/g, '')
  if (/^[a-z][a-z0-9]{0,23}$/.test(ascii)) return ascii
  let n = 0
  const text = display.trim()
  for (let i = 0; i < text.length; i += 1) n = (n * 33 + text.charCodeAt(i)) >>> 0
  return `site${n.toString(36).padStart(6, '0').slice(-6)}`
}

function phpVersion(installPath: string): string {
  const root = path.join(installPath, 'php')
  const rows: string[] = []
  if (exists(root)) {
    for (const name of fs.readdirSync(root)) {
      if (!/^\d+$/.test(name)) continue
      if (exists(path.join(root, name, 'php.exe')) || exists(path.join(root, name, 'php-cgi.exe'))) rows.push(name)
    }
  }
  if (rows.includes('74')) return '74'
  return rows.sort()[0] || '74'
}

function findPhp(installPath: string): string {
  const preferred = path.join(installPath, 'php', '74', 'php.exe')
  if (exists(preferred)) return preferred
  const root = path.join(installPath, 'php')
  if (!exists(root)) return ''
  for (const name of fs.readdirSync(root)) {
    const exe = path.join(root, name, 'php.exe')
    if (exists(exe)) return exe
  }
  return ''
}

async function currentEnv(): Promise<{ id: CoreEnvId; name: string; installPath: string } | null> {
  const snap = await detectEnvironments(false)
  const item =
    snap.items.find((row) => row.selected && row.installed && row.installPath) ||
    snap.items.find((row) => row.installed && row.installPath)
  if (!item?.installPath || (item.id !== 'bt' && item.id !== 'xp')) return null
  return { id: item.id, name: item.name, installPath: item.installPath }
}

async function readSitesPath(installPath: string): Promise<string> {
  const php = findPhp(installPath)
  if (!php) return ''
  const files = [
    path.join(installPath, 'panel', 'data', 'db', 'panel.db'),
    path.join(installPath, 'panel', 'data', 'default.db')
  ]
  for (const file of files) {
    if (!exists(file)) continue
    const script = `<?php
$p=new PDO('sqlite:'.${JSON.stringify(file.replace(/\\/g, '/'))});
$t=$p->query("SELECT name FROM sqlite_master WHERE type='table' AND name='config'")->fetchColumn();
if(!$t){echo '';exit;}
$v=$p->query('SELECT sites_path FROM config WHERE id=1')->fetchColumn();
echo is_string($v)?$v:'';`
    const tmp = path.join(app.getPath('temp'), `jz-sites-path-${Date.now()}.php`)
    fs.writeFileSync(tmp, script, 'utf-8')
    try {
      let stdout = ''
      try {
        const res = await execFileAsync(php, ['-d', 'display_errors=0', tmp], { timeout: 8000, windowsHide: true })
        stdout = String(res.stdout || '')
      } catch (error) {
        const err = error as { stdout?: string }
        stdout = String(err.stdout || '')
      }
      const value = stdout.replace(/^PHP Warning:.*$/gm, '').trim()
      if (value && exists(value)) return path.normalize(value)
    } finally {
      try {
        fs.unlinkSync(tmp)
      } catch {
        /* ignore */
      }
    }
  }
  return ''
}

async function wwwRoot(env: { id: CoreEnvId; installPath: string }): Promise<string> {
  const fromPanel = env.id === 'bt' ? await readSitesPath(env.installPath) : ''
  const candidates = fromPanel ? [fromPanel] : []
  if (env.id === 'xp') candidates.push(path.join(env.installPath, 'WWW'))
  else {
    candidates.push(path.join(path.parse(env.installPath).root, 'wwwroot'))
    candidates.push(path.join(env.installPath, 'wwwroot'))
  }
  return candidates.find((dir) => exists(dir)) || ''
}

function reusable(root: string): boolean {
  if (!exists(root)) return true
  const names = fs.readdirSync(root).filter((name) => !name.startsWith('.'))
  return names.every((name) => name === 'index.html' || name === '404.html')
}

function lastDevDone(): boolean {
  if (readDevProgress().done) return true
  const last = [...readMessages('dev')].reverse().find((item) => item.role === 'ai' && item.text.trim())
  return Boolean(last?.text.startsWith('开发完成'))
}

function toStatus(site: LocalSiteRecord, note = ''): LocalSiteStatus {
  if (!exists(site.root)) {
    writeLocalSite(null)
    return emptyStatus('上次的站点目录已经不在了，需要重新设置。')
  }
  setDevWorkspaceRoot(site.root)
  repairSealedWorkspace(site.root)
  const source = hasSource(site.root)
  const installed = source && isInstalled(site.root)
  const admin = installed ? siteAdminAccess(site.root, site.host) : { adminUrl: '', adminUser: '', adminPass: '' }
  return {
    ready: true,
    hasSource: source,
    installed,
    name: site.name,
    host: site.host,
    root: site.root,
    frontUrl: `http://${site.host}/`,
    adminUrl: admin.adminUrl,
    adminUser: admin.adminUser,
    adminPass: admin.adminPass,
    developed: lastDevDone(),
    envName: site.envName,
    note,
    files: source ? listFiles(site.root) : []
  }
}

function listFiles(root: string): string[] {
  const out: string[] = []
  const walk = (dir: string, rel: string): boolean => {
    if (out.length >= 2500) return true
    let names: string[] = []
    try {
      names = fs.readdirSync(dir)
    } catch {
      return false
    }
    let visible = false
    for (const name of names) {
      if (name.startsWith('.')) continue
      const nextRel = rel ? `${rel}/${name}` : name
      const full = path.join(dir, name)
      let stat: fs.Stats
      try {
        stat = fs.statSync(full)
      } catch {
        continue
      }
      if (stat.isDirectory()) {
        if (SKIP_DIR.has(name)) continue
        const child = walk(full, nextRel)
        if (!child && out.length < 2500) out.push(`${nextRel}/`)
        visible = true
      } else {
        out.push(nextRel)
        visible = true
      }
    }
    return visible
  }
  walk(root, '')
  return out.sort((a, b) => a.localeCompare(b, 'zh'))
}

function writeHosts(host: string): boolean {
  const file = 'C:\\Windows\\System32\\drivers\\etc\\hosts'
  let text = ''
  try {
    text = fs.readFileSync(file, 'utf-8')
  } catch {
    return false
  }
  if (new RegExp(`(?:^|\\s)${host.replace(/\./g, '\\.')}(?:\\s|$)`, 'im').test(text)) return true
  try {
    fs.appendFileSync(file, `\r\n127.0.0.1 ${host}\r\n`, 'utf-8')
    return true
  } catch {
    return false
  }
}

function vhostFile(installPath: string, host: string): string {
  return path.join(installPath, 'nginx', 'conf', 'vhost', `${host}.conf`)
}

/** 宝塔「运行目录」来自 Nginx root 和站点目录的差。FastAdmin 必须是 /public。 */
function setBtRunPublic(installPath: string, host: string, siteRoot: string): boolean {
  const pub = path.join(siteRoot, 'public')
  if (!exists(path.join(pub, 'index.php'))) return false
  const file = vhostFile(installPath, host)
  if (!exists(file)) return false
  const unix = siteRoot.replace(/\\/g, '/').replace(/\/+$/, '')
  const next = `${unix}/public`
  const text = fs.readFileSync(file, 'utf-8')
  const replaced = text.replace(/^(\s*root\s+).+?;/m, `$1${next};`)
  if (replaced === text) return text.includes(next)
  fs.writeFileSync(file, replaced, 'utf-8')
  return true
}

function writeBtSite(installPath: string, host: string, root: string, php: string): void {
  const vhostDir = path.join(installPath, 'nginx', 'conf', 'vhost')
  fs.mkdirSync(vhostDir, { recursive: true })
  const logs = path.join(installPath, 'wwwlogs')
  fs.mkdirSync(logs, { recursive: true })
  for (const kind of ['proxy', 'rewrite', 'redirect', 'static_cache']) {
    const dir = path.join(installPath, 'nginx', 'conf', kind, host)
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, `${host}.conf`)
    if (!exists(file)) fs.writeFileSync(file, kind === 'rewrite' ? REWRITE : '', 'utf-8')
  }
  const unixRoot = root.replace(/\\/g, '/')
  const unixLogs = logs.replace(/\\/g, '/')
  fs.writeFileSync(
    vhostFile(installPath, host),
    `server
{
    listen 80;
    server_name ${host};
    index index.php index.html index.htm;
    root ${unixRoot};
    include php/${php}.conf;
    include proxy/${host}/*.conf;
    include rewrite/${host}/*.conf;
    include redirect/${host}/*.conf;
    include static_cache/${host}/*.conf;
    access_log  ${unixLogs}/${host}.log;
    error_log  ${unixLogs}/${host}.error.log;
}
`,
    'utf-8'
  )
}

async function insertBtSite(installPath: string, host: string, root: string, remark: string, php: string): Promise<void> {
  const phpExe = findPhp(installPath)
  const db = path.join(installPath, 'panel', 'data', 'db', 'site.db')
  if (!phpExe || !exists(db)) throw new Error('没找到宝塔的网站列表，无法登记站点')
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ')
  const script = `<?php
$p=new PDO('sqlite:'.${JSON.stringify(db.replace(/\\/g, '/'))});
$p->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);
$name=${JSON.stringify(host)};
$path=${JSON.stringify(root.replace(/\\/g, '/'))};
$ps=${JSON.stringify(remark)};
$now=${JSON.stringify(now)};
$row=$p->query('SELECT id,path FROM sites WHERE lower(name)='.$p->quote(strtolower($name)))->fetch(PDO::FETCH_ASSOC);
if($row){
  $old=strtolower(str_replace('\\\\','/',(string)$row['path']));
  if($old===strtolower($path)){echo 'ok';exit;}
  echo 'exists';exit;
}
$cols=array_column($p->query('PRAGMA table_info(sites)')->fetchAll(PDO::FETCH_ASSOC),'name');
$fields=array('name','path','status','ps','addtime');
$values=array($name,$path,'1',$ps,$now);
if(in_array('project_type',$cols,true)){$fields[]='project_type';$values[]='PHP';}
if(in_array('type',$cols,true)){$fields[]='type';$values[]='PHP';}
if(in_array('type_version',$cols,true)){$fields[]='type_version';$values[]=${JSON.stringify(php)};}
$quoted=array_map(function($c){return '"'.str_replace('"','""',$c).'"';},$fields);
$sql='INSERT INTO sites ('.implode(',',$quoted).') VALUES ('.implode(',',array_fill(0,count($fields),'?')).')';
$p->prepare($sql)->execute($values);
$pid=(int)$p->lastInsertId();
$has=$p->query("SELECT name FROM sqlite_master WHERE type='table' AND name='domain'")->fetchColumn();
if($has){
  $p->prepare('INSERT INTO domain (pid,name,port,addtime) VALUES (?,?,80,?)')->execute(array($pid,$name,$now));
}
echo 'ok';`
  const tmp = path.join(app.getPath('temp'), `jz-add-site-${Date.now()}.php`)
  fs.writeFileSync(tmp, script, 'utf-8')
  try {
    let stdout = ''
    let stderr = ''
    try {
      const res = await execFileAsync(phpExe, ['-d', 'display_errors=0', tmp], { timeout: 8000, windowsHide: true })
      stdout = String(res.stdout || '')
      stderr = String(res.stderr || '')
    } catch (error) {
      const err = error as { stdout?: string; stderr?: string }
      stdout = String(err.stdout || '')
      stderr = String(err.stderr || '')
    }
    const out = `${stdout}\n${stderr}`.replace(/^PHP Warning:.*$/gm, '').trim()
    if (out.includes('exists')) throw new Error(`宝塔里已经有同名站点 ${host}`)
    if (!out.includes('ok')) throw new Error(out.slice(0, 160) || '登记到宝塔网站列表失败')
  } finally {
    try {
      fs.unlinkSync(tmp)
    } catch {
      /* ignore */
    }
  }
}

async function reloadNginx(installPath: string): Promise<void> {
  const nginxDir = path.join(installPath, 'nginx')
  const exe = path.join(nginxDir, 'nginx.exe')
  if (!exists(exe)) throw new Error('没有找到 Nginx')
  try {
    await execFileAsync('net', ['stop', 'nginx'], { timeout: 25000, windowsHide: true })
  } catch {
    /* 服务本来就停着 */
  }
  try {
    await execFileAsync('net', ['start', 'nginx'], { timeout: 25000, windowsHide: true })
    return
  } catch {
    /* 没有服务时直接拉起进程 */
  }
  spawn(exe, [], { cwd: nginxDir, detached: true, stdio: 'ignore', windowsHide: true }).unref()
}

function copyDefaults(installPath: string, root: string): void {
  const dataDir = path.join(installPath, 'panel', 'data')
  for (const name of ['defaultDoc.html', '404.html']) {
    const src = path.join(dataDir, name === 'defaultDoc.html' ? 'defaultDoc.html' : '404.html')
    const dest = path.join(root, name === 'defaultDoc.html' ? 'index.html' : '404.html')
    if (exists(src) && !exists(dest)) fs.copyFileSync(src, dest)
  }
}

export async function localSiteStatus(): Promise<LocalSiteStatus> {
  const saved = readLocalSite()
  if (!saved) return emptyStatus()
  return toStatus(saved)
}

export async function setupLocalSite(): Promise<LocalSiteStatus> {
  const saved = readLocalSite()
  if (saved && exists(saved.root)) {
    const env = await currentEnv()
    const notes: string[] = ['这个站点已经建好了。']
    if (env?.id === 'bt' && setBtRunPublic(env.installPath, saved.host, saved.root)) {
      notes.push('运行目录已改为 /public。')
      try {
        await reloadNginx(env.installPath)
      } catch {
        notes.push('Nginx 没有重载成功，请到宝塔里重启一次 Nginx。')
      }
    } else if (env?.id === 'bt') {
      try {
        await reloadNginx(env.installPath)
      } catch {
        /* 已经建好的站点，重载失败不挡后面下载 */
      }
    }
    writeHosts(saved.host)
    return toStatus(saved, notes.join(''))
  }
  const brand = String(readPanel().brand || '').trim()
  if (!brand) throw new Error('需求里还没有品牌名，没法给站点起名')
  const env = await currentEnv()
  if (!env) throw new Error('还没有检测到宝塔或小皮，请先装好本地环境')
  const www = await wwwRoot(env)
  if (!www) throw new Error('没找到面板的网站目录')
  const host = `${slugOf(brand)}.test`
  const root = path.join(www, host)
  if (!reusable(root)) throw new Error(`目录里已经有别的文件：${root}`)
  fs.mkdirSync(root, { recursive: true })
  copyDefaults(env.installPath, root)
  const php = phpVersion(env.installPath)
  const notes: string[] = []
  if (env.id === 'bt') {
    writeBtSite(env.installPath, host, root, php)
    if (setBtRunPublic(env.installPath, host, root)) notes.push('运行目录已改为 /public。')
    await insertBtSite(env.installPath, host, root, brand, php)
    try {
      await reloadNginx(env.installPath)
    } catch {
      notes.push('站点已登记。Nginx 没有重载成功，请到宝塔里重启一次 Nginx。')
    }
  } else {
    notes.push('目录已建好。小皮的网站列表还要在面板里确认一次。')
  }
  if (!writeHosts(host)) notes.push(`hosts 需要管理员权限。请手动加上：127.0.0.1 ${host}`)
  const site: LocalSiteRecord = { name: brand, host, root, envName: env.name }
  writeLocalSite(site)
  notes.push('数据库和后台还没装。先把源码下载到这个站点。')
  return toStatus(site, notes.join(' '))
}

function assertZipUrl(url: string): URL {
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:' || !ALLOW_HOSTS.has(parsed.hostname)) throw new Error('只从 FastAdmin 官网下载完整包')
  return parsed
}

function downloadFile(url: string, dest: string, hops = 0): Promise<void> {
  if (hops > 8) return Promise.reject(new Error('下载跳转次数过多'))
  const parsed = assertZipUrl(url)
  return new Promise((resolve, reject) => {
    const req = https.get(
      parsed,
      {
        timeout: 120000,
        headers: {
          'User-Agent': 'Mozilla/5.0',
          Accept: 'application/zip,*/*',
          Referer: 'https://www.fastadmin.net/download.html'
        }
      },
      (res) => {
        const loc = res.headers.location
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && loc) {
          res.resume()
          downloadFile(new URL(loc, parsed).toString(), dest, hops + 1).then(resolve, reject)
          return
        }
        if (!res.statusCode || res.statusCode >= 400) {
          reject(new Error(`下载失败 HTTP ${res.statusCode || '?'}`))
          return
        }
        const out = fs.createWriteStream(dest)
        res.pipe(out)
        out.on('finish', () => out.close(() => resolve()))
        out.on('error', reject)
      }
    )
    req.on('error', reject)
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('下载超时'))
    })
  })
}

function findFaRoot(dir: string): string {
  if (hasSource(dir)) return dir
  for (const name of fs.readdirSync(dir)) {
    const nested = path.join(dir, name)
    if (fs.statSync(nested).isDirectory() && hasSource(nested)) return nested
  }
  throw new Error('压缩包里没有 FastAdmin 源码')
}

function copyTree(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true })
  for (const name of fs.readdirSync(src)) {
    if (name === '.git') continue
    const from = path.join(src, name)
    const to = path.join(dest, name)
    if (fs.statSync(from).isDirectory()) copyTree(from, to)
    else fs.copyFileSync(from, to)
  }
}

function hasFullPackage(root: string): boolean {
  return (
    exists(path.join(root, 'thinkphp', 'base.php')) &&
    exists(path.join(root, 'vendor', 'autoload.php')) &&
    exists(path.join(root, 'public', 'assets', 'libs', 'jquery'))
  )
}

async function ensureFullPackage(root: string): Promise<void> {
  if (hasFullPackage(root)) return
  const work = path.join(app.getPath('temp'), 'jianzhan-zhiniao-full')
  fs.mkdirSync(work, { recursive: true })
  const zipPath = path.join(work, 'full.zip')
  await downloadFile(ZIP_URLS[0], zipPath)
  const unpacked = path.join(work, 'unpacked')
  if (exists(unpacked)) fs.rmSync(unpacked, { recursive: true, force: true })
  await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${unpacked.replace(/'/g, "''")}' -Force`],
    { timeout: 180000, windowsHide: true }
  )
  const src = findFaRoot(unpacked)
  for (const rel of ['thinkphp', 'vendor', 'public/assets/libs']) {
    const from = path.join(src, rel)
    const to = path.join(root, rel)
    if (!exists(from)) continue
    if (rel === 'thinkphp' && exists(path.join(to, 'base.php'))) continue
    if (rel === 'vendor' && exists(path.join(to, 'autoload.php'))) continue
    if (rel === 'public/assets/libs' && exists(path.join(to, 'jquery'))) continue
    copyTree(from, to)
  }
  if (!hasFullPackage(root)) throw new Error('官网完整包里没有框架或前端资源')
}

async function finishInstall(saved: LocalSiteRecord, extra: string[] = []): Promise<LocalSiteStatus> {
  await ensureFullPackage(saved.root)
  const env = await currentEnv()
  if (!env) throw new Error('还没有检测到宝塔或小皮，请先装好本地环境')
  const php = findPhp(env.installPath)
  if (!php) throw new Error('没找到 PHP，请先在面板里安装 PHP 7.4')
  const note = await installFastAdmin(saved, env, php)
  const { ensureJzcms } = await import('./JzcmsService')
  const jz = await ensureJzcms(saved.root, php)
  if (!jz.ok) throw new Error(jz.note)
  return toStatus(saved, [...extra, note, jz.note].filter(Boolean).join(''))
}

export async function installLocalSite(): Promise<LocalSiteStatus> {
  const saved = readLocalSite()
  if (!saved || !exists(saved.root)) throw new Error('还没有设置站点，请先一键设置站点')
  if (!hasSource(saved.root)) throw new Error('还没有源码，请先下载源码')
  return finishInstall(saved)
}

export async function downloadLocalSource(): Promise<LocalSiteStatus> {
  const saved = readLocalSite()
  if (!saved || !exists(saved.root)) throw new Error('还没有设置站点，请先一键设置站点')
  if (hasSource(saved.root)) return finishInstall(saved)
  const work = path.join(app.getPath('temp'), 'jianzhan-zhiniao-source')
  fs.mkdirSync(work, { recursive: true })
  const zipPath = path.join(work, 'fastadmin.zip')
  let last: Error | null = null
  for (const url of ZIP_URLS) {
    try {
      await downloadFile(url, zipPath)
      const fd = fs.openSync(zipPath, 'r')
      const buf = Buffer.alloc(4)
      fs.readSync(fd, buf, 0, 4, 0)
      fs.closeSync(fd)
      if (buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error('下载到的不是压缩包')
      last = null
      break
    } catch (error) {
      last = error instanceof Error ? error : new Error(String(error))
    }
  }
  if (last) throw last
  const unpacked = path.join(work, 'unpacked')
  if (exists(unpacked)) fs.rmSync(unpacked, { recursive: true, force: true })
  await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${unpacked.replace(/'/g, "''")}' -Force`],
    { timeout: 180000, windowsHide: true }
  )
  copyTree(findFaRoot(unpacked), saved.root)
  if (!hasSource(saved.root)) throw new Error('源码写进站点后，仍没有 think 和 application')
  const env = await currentEnv()
  const notes: string[] = []
  if (env?.id === 'bt' && setBtRunPublic(env.installPath, saved.host, saved.root)) {
    notes.push('运行目录已改为 /public。')
    try {
      await reloadNginx(env.installPath)
    } catch {
      notes.push('Nginx 没有重载成功，请到宝塔里重启一次 Nginx。')
    }
  }
  return finishInstall(saved, notes)
}

export async function localPhpExe(): Promise<string> {
  const env = await currentEnv()
  if (!env) return ''
  return findPhp(env.installPath)
}
