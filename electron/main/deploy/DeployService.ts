import { execFile } from 'child_process'
import crypto from 'crypto'
import fs from 'fs'
import http from 'http'
import https from 'https'
import os from 'os'
import path from 'path'
import { promisify } from 'util'
import { readLocalSite } from '../agent/buildSession'
import { accountDir, accountFile } from '../auth/userScope'
import { readVaultText, writeVaultText } from '../auth/VaultService'
import { localPhpExe } from '../build/LocalSiteService'
import { serverConn } from '../server/ServerService'
import { BaotaMcp } from './BaotaMcp'

const run = promisify(execFile)

/** 上线要用到的宝塔 MCP 工具，缺一个都不放行 */
const TOOLS: Record<string, string> = {
  SiteList: '获取网站列表',
  SiteCreate: '创建网站',
  SiteConfig: '配置网站',
  DomainManage: '网站域名管理',
  SiteSSLApply: '申请SSL证书',
  SiteSSLDeploy: '部署SSL证书',
  SiteCertList: '证书列表',
  SiteBackup: '备份网站',
  DatabaseList: '获取数据库列表',
  DatabaseCreate: '创建数据库',
  DatabaseBackup: '备份数据库',
  Upload: '上传',
  Bash: '执行命令',
  BashStatus: '查询命令状态',
  BashStop: '终止后台任务'
}

const PHP = '/www/server/php/74/bin/php'

const REWRITE = `location ~* ^/(application|addons|runtime|vendor|thinkphp|extend)/ {
  return 403;
}
location / {
  if (!-e $request_filename) {
    rewrite ^(.*)$ /index.php?s=$1 last;
    break;
  }
}`

export type DeployStepState = 'wait' | 'now' | 'done' | 'warn' | 'fail'
export type DeployStep = { id: string; label: string; detail: string; state: DeployStepState }
export type DeployCheck = { ok: boolean; missing: string[]; notes: string[] }
export type DeployResult = { siteUrl: string; adminUrl: string; first: boolean; warnings: string[] }

type DeployRecord = {
  domain: string
  serverId: string
  database: string
  username: string
  password: string
  at: string
  installed?: boolean
  siteRoot?: string
  siteUrl?: string
  adminUrl?: string
  deployedAt?: string
  steps?: DeployStep[]
  warnings?: string[]
}
export type DeployLast = {
  domain: string
  serverId: string
  siteUrl: string
  adminUrl: string
  adminUser: string
  adminPass: string
  at: string
  steps: DeployStep[]
  warnings: string[]
}

function recordFile(): string {
  return accountFile('deploys.json')
}

function readRecords(): DeployRecord[] {
  try {
    const list = JSON.parse(readVaultText(recordFile()) || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function saveRecord(rec: DeployRecord): void {
  const list = readRecords().filter((r) => !(r.domain === rec.domain && r.serverId === rec.serverId))
  list.unshift(rec)
  accountDir()
  writeVaultText(recordFile(), JSON.stringify(list, null, 2))
}

function sh(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

function phpQuote(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}

function dbKey(text: string, key: string): string {
  const m = text.match(new RegExp(`Env::get\\(\\s*'database\\.${key}'\\s*,\\s*'((?:\\\\'|[^'])*)'`))
  return m ? m[1].replace(/\'/g, "'") : ''
}

function patchDb(text: string, patch: Record<string, string>): string {
  for (const [key, value] of Object.entries(patch)) {
    const re = new RegExp(`(Env::get\\(\\s*'database\\.${key}'\\s*,\\s*')((?:\\\\'|[^'])*)(')`)
    text = text.replace(re, (_a, open: string, _old: string, close: string) => open + phpQuote(value) + close)
  }
  return text
}

function dbNameOf(domain: string): string {
  const base = domain.replace(/^www\./i, '').replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 11) || 'site'
  return `${base}_${crypto.createHash('md5').update(domain).digest('hex').slice(0, 4)}`
}

function cleanDomain(raw: string): string {
  const d = raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) throw new Error('域名格式不对，例如 www.example.com')
  return d
}

function adminEntryOf(root: string): string {
  const saved = readLocalSite()?.adminEntry
  if (saved && fs.existsSync(path.join(root, 'public', saved))) return saved
  const hit = fs
    .readdirSync(path.join(root, 'public'))
    .find((f) => /\.php$/i.test(f) && !['index.php', 'router.php', 'install.php'].includes(f.toLowerCase()) &&
      fs.readFileSync(path.join(root, 'public', f), 'utf8').includes("define('APP_PATH'"))
  return hit || 'admin.php'
}

async function dumpDatabase(phpExe: string, root: string, out: string): Promise<void> {
  const text = fs.readFileSync(path.join(root, 'application', 'database.php'), 'utf8')
  const conf = path.join(path.dirname(out), 'dump.json')
  fs.writeFileSync(conf, JSON.stringify({ db: dbKey(text, 'database'), user: dbKey(text, 'username'), pass: dbKey(text, 'password'), out }))
  const script = path.join(path.dirname(out), 'dump.php')
  fs.writeFileSync(
    script,
    `<?php
$c=json_decode(file_get_contents($argv[1]),true);
$pdo=new PDO('mysql:host=127.0.0.1;port=3306;dbname='.$c['db'].';charset=utf8mb4',$c['user'],$c['pass']);
$pdo->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);
$f=fopen($c['out'],'w');
fwrite($f,"SET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n");
foreach($pdo->query("SHOW FULL TABLES WHERE Table_type='BASE TABLE'")->fetchAll(PDO::FETCH_NUM) as $row){
  $t=$row[0];
  $create=$pdo->query('SHOW CREATE TABLE \`'.$t.'\`')->fetch(PDO::FETCH_NUM);
  fwrite($f,'DROP TABLE IF EXISTS \`'.$t."\`;\n".$create[1].";\n");
  $st=$pdo->query('SELECT * FROM \`'.$t.'\`',PDO::FETCH_NUM);
  $buf=array();
  while($r=$st->fetch()){
    $buf[]='('.implode(',',array_map(function($v)use($pdo){return $v===null?'NULL':$pdo->quote($v);},$r)).')';
    if(count($buf)>=200){fwrite($f,'INSERT INTO \`'.$t.'\` VALUES '.implode(',',$buf).";\n");$buf=array();}
  }
  if($buf)fwrite($f,'INSERT INTO \`'.$t.'\` VALUES '.implode(',',$buf).";\n");
}
fwrite($f,"SET FOREIGN_KEY_CHECKS=1;\n");
fclose($f);
echo 'dump ok';`
  )
  try {
    const { stdout } = await run(phpExe, [script, conf], { timeout: 300000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 })
    if (!stdout.includes('dump ok')) throw new Error(stdout.slice(-300) || '导出没有完成')
  } finally {
    fs.rmSync(conf, { force: true })
    fs.rmSync(script, { force: true })
  }
}

async function tarGz(cwd: string, out: string, excludes: string[], items = ['.']): Promise<void> {
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
  const args = ['-czf', out, ...excludes.flatMap((x) => ['--exclude', x]), '-C', cwd, ...items]
  await run(fs.existsSync(tar) ? tar : 'tar', args, { timeout: 600000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 })
}

function sha256(file: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

function pickCommand(action: unknown): { cmd: string; shell: 'cmd' | 'powershell' } | null {
  if (typeof action === 'string') return { cmd: action, shell: 'powershell' }
  if (!action || typeof action !== 'object') return null
  const entries = Object.entries(action as Record<string, unknown>)
  const flat = entries.flatMap(([k, v]) =>
    typeof v === 'string' ? [[k, v] as const] : v && typeof v === 'object' ? Object.entries(v).filter(([, x]) => typeof x === 'string').map(([k2, x]) => [`${k}.${k2}`, String(x)] as const) : []
  )
  const win = flat.find(([k, v]) => /win|powershell|cmd/i.test(k) && v.includes('<LOCAL_FILE>')) || flat.find(([, v]) => v.includes('<LOCAL_FILE>'))
  if (!win) return null
  return { cmd: win[1], shell: /cmd/i.test(win[0]) && !/powershell/i.test(win[0]) ? 'cmd' : 'powershell' }
}

/** 宝塔的 SiteSSLApply 只签发不部署，这里补上部署；返回空串表示 https 已开启，否则是提示 */
async function ensureSsl(mcp: BaotaMcp, domain: string): Promise<string> {
  const sslOn = async () =>
    Boolean(((await mcp.must('SiteList', { search: domain })).data?.sites || []).find((x: any) => x.name === domain)?.ssl?.enabled)
  if (await sslOn()) return ''
  const findCert = async () =>
    ((await mcp.must('SiteCertList', { search: domain, status_filter: 'valid' })).data?.certs || [])
      .filter((c: any) => c?.hash && (c.subject === domain || [].concat(c.dns || []).map(String).includes(domain)))
      .sort((a: any, b: any) => Number(b.endtime || 0) - Number(a.endtime || 0))[0]
  let cert = await findCert()
  if (!cert) {
    const r = await mcp.call('SiteSSLApply', { site_name: domain, domains: [domain], validation: 'http' }, 600000)
    if (!r.status) return `SSL 没申请下来：${r.msg}。域名解析生效后，再点一次上线即可`
    if (await sslOn()) return ''
    cert = await findCert()
    if (!cert) return '证书申请成功，但证书库里没找到它，请在宝塔 SSL 页手动部署'
  }
  const d = await mcp.call('SiteSSLDeploy', { site_name: domain, ssl_hash: String(cert.hash) })
  if (!d.status) return `证书部署失败：${d.msg}`
  return (await sslOn()) ? '' : '证书已部署，但网站还没显示开启 SSL，请在宝塔 SSL 页看一下'
}

async function upload(mcp: BaotaMcp, file: string): Promise<string> {
  const size = fs.statSync(file).size
  const digest = sha256(file)
  let r = await mcp.must('Upload', { file_name: path.basename(file), size, sha256: digest })
  for (let i = 0; i < 6; i++) {
    const d = { ...r, ...(r.data || {}) }
    if (d.ready) return String(d.path)
    const picked = pickCommand(d.next_action)
    if (!picked) throw new Error(`上传 ${path.basename(file)} 时宝塔没有给出上传命令：${r.msg}`)
    const cmd = picked.cmd.replace(/(["']?)<LOCAL_FILE>(["']?)/g, (_a, q1: string, q2: string) => (q1 || q2 ? `${q1}${file}${q2}` : `"${file}"`))
    if (picked.shell === 'cmd') await run('cmd.exe', ['/d', '/s', '/c', cmd], { timeout: 1800000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 })
    else await run('powershell.exe', ['-NoProfile', '-Command', cmd], { timeout: 1800000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 })
    r = await mcp.must('Upload', { file_id: d.file_id, size, sha256: digest })
  }
  throw new Error(`上传 ${path.basename(file)} 没有完成`)
}

function fetchStatus(url: string): Promise<number> {
  return new Promise((resolve) => {
    const lib = url.startsWith('https') ? https : http
    const req = lib.get(url, { timeout: 20000, rejectUnauthorized: false }, (res) => {
      res.resume()
      resolve(res.statusCode || 0)
    })
    req.on('timeout', () => req.destroy())
    req.on('error', () => resolve(0))
  })
}

async function connect(serverId: string): Promise<BaotaMcp> {
  const mcp = new BaotaMcp(serverConn(serverId))
  await mcp.open()
  return mcp
}

/** 上线前自检：工具权限、www 用户、PHP 7.4、tar、mysql */
export async function checkDeploy(serverId: string): Promise<DeployCheck> {
  const mcp = await connect(serverId)
  const have = new Set(await mcp.tools())
  const missing = Object.keys(TOOLS).filter((t) => !have.has(t)).map((t) => `${TOOLS[t]}（${t}）`)
  if (missing.length) return { ok: false, missing, notes: ['到宝塔「宝塔MCP服务 → 安全授权 → 凭据权限管理」里勾上这些工具，保存后再点自检'] }
  const probe = await mcp.bash(
    `id www >/dev/null 2>&1 && echo user-ok; test -x ${PHP} && echo php-ok; command -v tar >/dev/null && echo tar-ok; command -v mysql >/dev/null && echo mysql-ok`,
    '建站智脑上线自检'
  )
  const notes: string[] = []
  if (!probe.out.includes('user-ok')) notes.push('服务器上没有 www 用户，站点文件的属主没法设置')
  if (!probe.out.includes('php-ok')) notes.push('服务器没装 PHP 7.4，请在宝塔软件商店里安装')
  if (!probe.out.includes('tar-ok')) notes.push('服务器没有 tar 命令')
  if (!probe.out.includes('mysql-ok')) notes.push('服务器没装 MySQL，请在宝塔软件商店里安装')
  return { ok: notes.length === 0, missing, notes }
}

const STEPS: [string, string][] = [
  ['check', '检查宝塔权限和服务器环境'],
  ['site', '创建网站和数据库'],
  ['pack', '打包站点文件和数据库'],
  ['upload', '上传站点文件'],
  ['install', '解压、导入数据、设置权限'],
  ['config', '运行目录 public 和伪静态'],
  ['ssl', '申请并部署 SSL 证书'],
  ['verify', '检查前台和后台能否打开']
]

/** 当前本地站点的上线记录，不含数据库密码 */
export function listDeploys(): DeployLast[] {
  const local = readLocalSite()
  const root = local?.root
  if (!root) return []
  return readRecords()
    .filter((r) => r.siteRoot === root && r.siteUrl && r.deployedAt)
    .map((r) => ({ domain: r.domain, serverId: r.serverId, siteUrl: r.siteUrl!, adminUrl: r.adminUrl || '', adminUser: local.adminUser || '', adminPass: local.adminPass || '', at: r.deployedAt!, steps: r.steps || [], warnings: r.warnings || [] }))
}

/** 上线成功过的站点，按本地根目录对，不含数据库密码 */
export function deployedSites(): { siteRoot: string; domain: string; siteUrl: string; deployedAt: string }[] {
  return readRecords()
    .filter((r) => r.siteRoot && r.siteUrl && r.deployedAt)
    .map((r) => ({ siteRoot: r.siteRoot!, domain: r.domain, siteUrl: r.siteUrl!, deployedAt: r.deployedAt! }))
}

export async function runDeploy(serverId: string, rawDomain: string, onProgress: (steps: DeployStep[]) => void): Promise<DeployResult> {
  const domain = cleanDomain(rawDomain)
  const site = readLocalSite()
  if (!site?.root || !fs.existsSync(site.root)) throw new Error('本地站点不存在，先完成开发')
  const phpExe = await localPhpExe()
  if (!phpExe) throw new Error('找不到本机 PHP')
  const record = readRecords().find((r) => r.domain === domain && r.serverId === serverId)
  const steps: DeployStep[] = STEPS.map(([id, label]) => ({ id, label, detail: '', state: 'wait' }))
  const warnings: string[] = []
  const set = (id: string, state: DeployStepState, detail = '') => {
    const s = steps.find((x) => x.id === id)
    if (s) Object.assign(s, { state, detail: detail || s.detail })
    onProgress(steps.map((x) => ({ ...x })))
  }
  let current = 'check'
  const step = async <T>(id: string, fn: () => Promise<T>): Promise<T> => {
    current = id
    set(id, 'now')
    const out = await fn()
    if (steps.find((x) => x.id === id)?.state === 'now') set(id, 'done')
    return out
  }
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'jz-deploy-'))
  try {
    const mcp = await connect(serverId)
    await step('check', async () => {
      const c = await checkDeploy(serverId)
      if (!c.ok) throw new Error([...c.missing.map((m) => `缺少权限：${m}`), ...c.notes].join('；'))
    })
    const sitePath = `/www/wwwroot/${domain}`
    let first = !record?.installed
    const siteTar = path.join(work, 'site.tar.gz')
    const confTar = path.join(work, 'conf.tar.gz')
    let db = record
    await step('site', async () => {
      const list = await mcp.must('SiteList', { search: domain })
      const exists = (list.data?.sites || []).some((s: any) => s.name === domain)
      if (exists && !record) throw new Error(`服务器上已经有 ${domain} 这个网站，但不是建站智脑上线的。为了不覆盖它，请换个域名，或先在宝塔里删掉它`)
      if (!exists && db) {
        if (db.installed) db = undefined
        first = true
      }
      if (!exists) await mcp.must('SiteCreate', { domain, site_path: sitePath, php_version: '74' })
      if (db) {
        const own = db.database
        const dbs = await mcp.must('DatabaseList', { search: own })
        if (!(dbs.data?.databases || []).some((x: any) => x.name === own)) {
          db = undefined
          first = true
        }
      }
      if (!db) {
        const name = dbNameOf(domain)
        const dbs = await mcp.must('DatabaseList', { search: name })
        if ((dbs.data?.databases || []).some((x: any) => x.name === name)) throw new Error(`服务器上已经有数据库 ${name}，请先在宝塔里删掉它`)
        const created = await mcp.must('DatabaseCreate', { name, db_user: name, address: '127.0.0.1', ps: `建站智脑 ${domain}` })
        const password = String(created.data?.password || created.password || '')
        if (!password) throw new Error('创建数据库后宝塔没有返回密码')
        db = { domain, serverId, database: String(created.data?.name || name), username: String(created.data?.username || name), password, at: new Date().toISOString() }
        saveRecord(db)
      } else if (exists && !first) {
        const bak = await Promise.all([mcp.call('SiteBackup', { site_name: domain }), mcp.call('DatabaseBackup', { name: db.database })])
        const failed = bak.filter((b) => !b.status).map((b) => b.msg)
        if (failed.length) throw new Error(`上线前备份失败，没有继续：${failed.join('；')}`)
        set('site', 'done', '已有网站，上线前已备份网站和数据库')
      }
    })
    await step('pack', async () => {
      await tarGz(site.root, siteTar, [
        './runtime/log', './runtime/cache', './runtime/temp', './runtime/jz/backups', './.git', './.env',
        './application/database.php', './public/install.php', './.user.ini', './public/.user.ini'
      ])
      const conf = path.join(work, 'conf')
      fs.mkdirSync(path.join(conf, 'application'), { recursive: true })
      const local = fs.readFileSync(path.join(site.root, 'application', 'database.php'), 'utf8')
      fs.writeFileSync(
        path.join(conf, 'application', 'database.php'),
        patchDb(local, { hostname: '127.0.0.1', hostport: '3306', database: db!.database, username: db!.username, password: db!.password })
      )
      fs.writeFileSync(path.join(conf, '.jz-my.cnf'), `[client]\nuser=${db!.username}\npassword="${db!.password.replace(/"/g, '\\"')}"\nhost=127.0.0.1\n`)
      if (first) await dumpDatabase(phpExe, site.root, path.join(conf, '.jz-site.sql'))
      await tarGz(conf, confTar, [])
      fs.rmSync(conf, { recursive: true, force: true })
      set('pack', 'done', `${(fs.statSync(siteTar).size / 1048576).toFixed(1)} MB`)
    })
    const [upSite, upConf] = await step('upload', async () => [await upload(mcp, siteTar), await upload(mcp, confTar)])
    await step('install', async () => {
      const S = sh(sitePath)
      const script = [
        'set -e',
        `trap ${sh(`rm -f ${S}/.jz-my.cnf ${S}/.jz-site.sql`)} EXIT`,
        `mkdir -p ${S}`,
        `tar --no-same-owner --no-same-permissions --warning=no-timestamp -xzf ${sh(upSite)} -C ${S}`,
        `tar --no-same-owner --no-same-permissions --warning=no-timestamp -xzf ${sh(upConf)} -C ${S}`,
        `chmod 600 ${S}/.jz-my.cnf`,
        first
          ? `mysql --defaults-extra-file=${S}/.jz-my.cnf ${sh(db!.database)} < ${S}/.jz-site.sql`
          : `cd ${S} && ${PHP} addons/jzcms/tools/schema.php runtime/jz/site.json --keep`,
        `rm -f ${S}/.jz-my.cnf ${S}/.jz-site.sql ${S}/dump.php ${S}/public/install.php ${sh(upSite)} ${sh(upConf)}`,
        `mkdir -p ${S}/runtime ${S}/public/uploads`,
        `find ${S} -name .user.ini -prune -o -exec chown www:www {} +`,
        `find ${S} -name .user.ini -prune -o -type d -exec chmod 755 {} +`,
        `find ${S} -name .user.ini -prune -o -type f -exec chmod 644 {} +`,
        `chmod -R 775 ${S}/runtime ${S}/public/uploads`,
        'echo deploy-ok'
      ].join('\n')
      const r = await mcp.bash(script, `建站智脑上线 ${domain}`)
      if (!r.ok || !r.out.includes('deploy-ok')) throw new Error(`服务器上解压或导入失败：${r.out.slice(-500)}`)
      saveRecord({ ...db!, installed: true })
    })
    await step('config', async () => {
      await mcp.must('SiteConfig', { site_name: domain, action: 'php_version', value: '74' })
      await mcp.must('SiteConfig', { site_name: domain, action: 'run_path', value: '/public' })
      await mcp.must('SiteConfig', { site_name: domain, action: 'rewrite', value: REWRITE })
    })
    await step('ssl', async () => {
      const problem = await ensureSsl(mcp, domain)
      if (problem) {
        warnings.push(problem)
        set('ssl', 'warn', problem)
      }
    })
    const entry = adminEntryOf(site.root)
    const scheme = steps.find((s) => s.id === 'ssl')?.state === 'done' ? 'https' : 'http'
    const siteUrl = `${scheme}://${domain}`
    const adminUrl = `${siteUrl}/${entry}`
    await step('verify', async () => {
      const [home, admin] = await Promise.all([fetchStatus(`${siteUrl}/`), fetchStatus(`${adminUrl}/index/login`)])
      if (home !== 200 || admin !== 200) {
        warnings.push(`前台 ${home || '打不开'}，后台 ${admin || '打不开'}。如果域名刚解析，等几分钟再打开看看`)
        set('verify', 'warn', `前台 ${home || '-'} · 后台 ${admin || '-'}`)
      } else set('verify', 'done', '前台、后台都是 200')
    })
    if (db) saveRecord({ ...db, installed: true, siteRoot: site.root, siteUrl, adminUrl, deployedAt: new Date().toISOString(), steps, warnings })
    return { siteUrl, adminUrl, first, warnings }
  } catch (error) {
    set(current, 'fail', error instanceof Error ? error.message : String(error))
    throw error
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
}
