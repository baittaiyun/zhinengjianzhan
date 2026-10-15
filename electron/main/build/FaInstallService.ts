import { execFile, execFileSync } from 'child_process'
import crypto from 'crypto'
import fs from 'fs'
import http from 'http'
import path from 'path'
import { promisify } from 'util'
import { app, shell } from 'electron'
import { readLocalSite, readPanel, writeLocalSite, type LocalSiteRecord } from '../agent/buildSession'
import type { CoreEnvId } from '../localenv/types'

const execFileAsync = promisify(execFile)

const ADMIN_USER = 'admin'
const ADMIN_EMAIL = 'admin@admin.com'

type EnvInfo = { id: CoreEnvId; installPath: string }

function exists(target: string): boolean {
  try {
    return fs.existsSync(target)
  } catch {
    return false
  }
}

function lockFile(root: string): string {
  return path.join(root, 'application', 'admin', 'command', 'Install', 'install.lock')
}

function dbNameOf(host: string): string {
  const base = host.split('.')[0].replace(/[^a-z0-9]/gi, '') || 'site'
  return base.slice(0, 16)
}

function siteNameOf(site: LocalSiteRecord): string {
  const brand = String(readPanel().brand || site.name || '').trim()
  if (!brand || /fastadmin/i.test(brand)) return '本地站点'
  return brand.slice(0, 30)
}

function phpQuote(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}

function runPhp(phpExe: string, code: string, timeout = 20000): string {
  const tmp = path.join(app.getPath('temp'), `jz-fa-install-${Date.now()}.php`)
  fs.writeFileSync(tmp, code, 'utf-8')
  try {
    return String(
      execFileSync(phpExe, ['-d', 'display_errors=0', tmp], {
        timeout,
        windowsHide: true,
        encoding: 'utf-8'
      }) || ''
    )
      .replace(/^PHP (?:Warning|Notice|Deprecated):.*$/gm, '')
      .trim()
  } finally {
    try {
      fs.unlinkSync(tmp)
    } catch {
      /* 临时脚本删不掉不影响安装 */
    }
  }
}

function mysqlPasswordHints(installPath: string, phpExe: string): string[] {
  const out: string[] = []
  const files = [
    path.join(installPath, 'panel', 'data', 'mysql_root.pl'),
    path.join(installPath, 'panel', 'data', 'default.pl')
  ]
  for (const file of files) {
    if (!exists(file)) continue
    const text = fs.readFileSync(file, 'utf-8').trim()
    if (text && text.length < 80 && !text.includes('<')) out.push(text)
  }
  const dbFile = [
    path.join(installPath, 'panel', 'data', 'default.db'),
    path.join(installPath, 'panel', 'data', 'db', 'default.db')
  ].find((file) => exists(file))
  if (dbFile) {
    try {
      const value = runPhp(
        phpExe,
        `<?php
$p=new PDO('sqlite:'.${JSON.stringify(dbFile.replace(/\\/g, '/'))});
$r=$p->query('select mysql_root from config where id=1');
$v=$r?$r->fetchColumn():'';
if(is_string($v)&&$v!==''&&strpos($v,'BT-0x:')!==0) echo $v;`
      )
      if (value) out.push(value)
    } catch {
      /* 面板库读不到就继续试别的密码 */
    }
  }
  out.push('')
  return [...new Set(out)]
}

async function probeMysqlPassword(phpExe: string, installPath: string): Promise<string> {
  for (const password of mysqlPasswordHints(installPath, phpExe)) {
    try {
      await execFileAsync(
        phpExe,
        ['-r', `new PDO('mysql:host=127.0.0.1;port=3306','root',${JSON.stringify(password)});`],
        { timeout: 8000, windowsHide: true }
      )
      return password
    } catch {
      /* 下一组 */
    }
  }
  throw new Error('连不上本机 MySQL。请先在宝塔里确认 MySQL 已启动。')
}

function silenceDeprecations(root: string): void {
  const installFile = path.join(root, 'public', 'install.php')
  if (exists(installFile)) {
    const text = fs.readFileSync(installFile, 'utf-8')
    if (!text.includes('E_DEPRECATED')) {
      fs.writeFileSync(
        installFile,
        text.replace('<?php', '<?php\nerror_reporting(E_ALL & ~E_DEPRECATED & ~E_STRICT);\n'),
        'utf-8'
      )
    }
  }
  // 框架启动时会把 error_reporting 改回 E_ALL，花括号写法才会被当成安装失败
  const errorFile = path.join(root, 'thinkphp', 'library', 'think', 'Error.php')
  if (!exists(errorFile)) return
  const errorText = fs.readFileSync(errorFile, 'utf-8')
  if (errorText.includes('E_ALL & ~E_DEPRECATED')) return
  if (!errorText.includes('error_reporting(E_ALL);')) return
  fs.writeFileSync(errorFile, errorText.replace('error_reporting(E_ALL);', 'error_reporting(E_ALL & ~E_DEPRECATED & ~E_STRICT);'), 'utf-8')
}

function databaseTableCount(phpExe: string, password: string, database: string): number {
  const name = database.replace(/[^a-zA-Z0-9_]/g, '')
  if (!name) return 0
  try {
    const out = runPhp(
      phpExe,
      `<?php
$pdo=new PDO('mysql:host=127.0.0.1;port=3306','root',${JSON.stringify(password)});
$st=$pdo->prepare('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=?');
$st->execute(array(${JSON.stringify(name)}));
echo (int)$st->fetchColumn();`
    )
    const count = Number(out)
    return Number.isFinite(count) ? count : 0
  } catch {
    return 0
  }
}

function panelDatabaseFile(env: EnvInfo): string {
  return path.join(env.installPath, 'panel', 'data', 'db', 'database.db').replace(/\\/g, '/')
}

function panelDbAccount(env: EnvInfo, phpExe: string, database: string): { username: string; password: string } | null {
  if (env.id !== 'bt') return null
  const file = panelDatabaseFile(env)
  if (!exists(file)) return null
  try {
    const out = runPhp(
      phpExe,
      `<?php
$db=${JSON.stringify(database)};
$file=${JSON.stringify(file)};
if(!is_file($file)){ echo ''; exit; }
$p=new PDO('sqlite:'.$file);
$tables=$p->query("SELECT name FROM sqlite_master WHERE type='table' AND name='databases'")->fetchAll(PDO::FETCH_COLUMN);
if(!$tables){ echo ''; exit; }
$st=$p->prepare('SELECT username,password FROM databases WHERE name=?');
$st->execute(array($db));
$row=$st->fetch(PDO::FETCH_ASSOC);
if(!$row){ echo ''; exit; }
$user=trim((string)$row['username']);
$pass=(string)$row['password'];
if($user!==''&&$pass!==''){ echo $user."\\n".$pass; exit; }
echo '';`
    )
    const line = out.indexOf('\n')
    if (line <= 0) return null
    const username = out.slice(0, line).trim()
    const password = out.slice(line + 1).trim()
    if (!username || !password) return null
    return { username, password }
  } catch {
    return null
  }
}

function postInstall(host: string, fields: Record<string, string>): Promise<{ code: number; msg: string; data?: { adminName?: string } }> {
  const body = new URLSearchParams(fields).toString()
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host,
        port: 80,
        path: '/install.php',
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body),
          'X-Requested-With': 'XMLHttpRequest'
        },
        timeout: 180000
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf-8')
          const start = raw.indexOf('{')
          const end = raw.lastIndexOf('}')
          try {
            if (start < 0 || end <= start) throw new Error('no json')
            resolve(JSON.parse(raw.slice(start, end + 1)) as { code: number; msg: string; data?: { adminName?: string } })
          } catch {
            const text = raw
              .replace(/<[^>]+>/g, ' ')
              .replace(/Deprecated:.*$/gm, '')
              .replace(/\s+/g, ' ')
              .trim()
            reject(new Error(text.slice(0, 160) || `安装失败 HTTP ${res.statusCode || '?'}`))
          }
        })
      }
    )
    req.on('error', reject)
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('安装请求超时'))
    })
    req.write(body)
    req.end()
  })
}

function readEnv(root: string): Record<string, string> {
  const file = path.join(root, '.env')
  if (!exists(file)) return {}
  const out: Record<string, string> = {}
  for (const line of fs.readFileSync(file, 'utf-8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/)
    if (match) out[match[1].toLowerCase()] = match[2].trim()
  }
  return out
}

function readDatabaseAccount(root: string): { username: string; password: string; database: string } | null {
  const file = path.join(root, 'application', 'database.php')
  if (!exists(file)) return null
  const text = fs.readFileSync(file, 'utf8')
  const pick = (key: string) => {
    const matched = text.match(new RegExp(`Env::get\\(\\s*'database\\.${key}'\\s*,\\s*'((?:\\\\'|[^'])*)'`))
    return matched ? matched[1].replace(/\\'/g, "'") : ''
  }
  const username = pick('username')
  const password = pick('password')
  const database = pick('database')
  if (!username || !password || !database) return null
  return { username, password, database }
}

function writeDatabasePhp(root: string, patch: Record<string, string>): void {
  const file = path.join(root, 'application', 'database.php')
  let text = fs.readFileSync(file, 'utf-8')
  for (const [key, value] of Object.entries(patch)) {
    const re = new RegExp(`(Env::get\\(\\s*'database\\.${key}'\\s*,\\s*')((?:\\\\'|[^'])*)(')`)
    if (!re.test(text)) continue
    text = text.replace(re, (_all, open: string, _old: string, close: string) => open + phpQuote(value) + close)
  }
  fs.writeFileSync(file, text, 'utf-8')
  const envFile = path.join(root, '.env')
  if (exists(envFile)) fs.unlinkSync(envFile)
}

function applyEnvToDatabase(root: string): void {
  const env = readEnv(root)
  const patch: Record<string, string> = {}
  for (const key of ['hostname', 'hostport', 'database', 'prefix', 'charset']) {
    if (env[key]) patch[key] = env[key]
  }
  if (!patch.hostname) patch.hostname = '127.0.0.1'
  if (!patch.hostport) patch.hostport = '3306'
  writeDatabasePhp(root, patch)
}

export function siteAdminAccess(root: string, host: string): { adminUrl: string; adminUser: string; adminPass: string } {
  const saved = readLocalSite()
  const same = saved?.root === root
  const storedEntry = same && saved?.adminEntry && exists(path.join(root, 'public', saved.adminEntry)) ? saved.adminEntry : ''
  const entry = storedEntry || adminEntry(root)
  return {
    adminUrl: host ? `http://${host}/${entry}/index/login` : '',
    adminUser: (same && saved?.adminUser) || ADMIN_USER,
    adminPass: (same && saved?.adminPass) || ''
  }
}

function adminEntry(root: string): string {
  const skip = new Set(['index.php', 'install.php', 'router.php'])
  try {
    const names = fs.readdirSync(path.join(root, 'public')).filter((item) => item.toLowerCase().endsWith('.php') && !skip.has(item.toLowerCase()))
    return names.find((item) => item.toLowerCase() !== 'admin.php') || names[0] || 'admin.php'
  } catch {
    return 'admin.php'
  }
}

function randomAlpha(length: number): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz'
  const bytes = crypto.randomBytes(length)
  let out = ''
  for (const byte of bytes) out += chars[byte % chars.length]
  return out
}

function dbPassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const bytes = crypto.randomBytes(10)
  let out = ''
  for (const byte of bytes) out += chars[byte % chars.length]
  return out
}

/** 按宝塔「添加数据库」同款：只写 panel/data/db/database.db，列表里已有就用已有密码，没有才新建并随机密码。 */
function ensureBaotaDatabase(env: EnvInfo, phpExe: string, rootPass: string, database: string, site: LocalSiteRecord): { username: string; password: string } {
  if (env.id !== 'bt') throw new Error('当前不是宝塔环境，建不了面板数据库')
  const username = database
  const existing = panelDbAccount(env, phpExe, database)
  const password = existing?.password || dbPassword()
  const panelFile = panelDatabaseFile(env)
  const siteDb = path.join(env.installPath, 'panel', 'data', 'db', 'site.db').replace(/\\/g, '/')
  if (!exists(panelFile)) throw new Error('没找到宝塔数据库列表')
  const result = runPhp(
    phpExe,
    `<?php
$db=${JSON.stringify(database)};
$user=${JSON.stringify(username)};
$pass=${JSON.stringify(password)};
$root=${JSON.stringify(rootPass)};
$ps=${JSON.stringify(site.name || database)};
$siteHost=${JSON.stringify(site.host || '')};
$panel=${JSON.stringify(panelFile)};
$siteDb=${JSON.stringify(siteDb)};
$pid=0;
if(is_file($siteDb)){
  $sp=new PDO('sqlite:'.$siteDb);
  $st=$sp->prepare('SELECT id FROM sites WHERE lower(name)=?');
  $st->execute(array(strtolower($siteHost)));
  $pid=(int)$st->fetchColumn();
}
$pdo=new PDO('mysql:host=127.0.0.1;port=3306;charset=utf8','root',$root);
$pdo->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);
$has=$pdo->query('SHOW DATABASES LIKE '.$pdo->quote($db))->fetchColumn();
if(!$has){
  $pdo->exec('CREATE DATABASE \`'.$db.'\` DEFAULT CHARACTER SET utf8 COLLATE utf8_general_ci');
}
foreach(array('localhost','127.0.0.1') as $host){
  try { $pdo->exec("DROP USER '".$user."'@'".$host."'"); } catch (Throwable $e) {}
  $pdo->exec("CREATE USER '".$user."'@'".$host."' IDENTIFIED BY ".$pdo->quote($pass));
  $pdo->exec("GRANT ALL PRIVILEGES ON \`".$db."\`.* TO '".$user."'@'".$host."'");
}
$pdo->exec('FLUSH PRIVILEGES');
$p=new PDO('sqlite:'.$panel);
$p->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);
$n=(int)$p->query('SELECT count(*) FROM databases WHERE name='.$p->quote($db))->fetchColumn();
if($n>0){
  $p->prepare('UPDATE databases SET username=?, password=?, accept=?, ps=? WHERE name=?')->execute(array($user,$pass,'127.0.0.1',$ps,$db));
  echo "PASS\\n".$pass;
  exit;
}
$cols=array_column($p->query('PRAGMA table_info(databases)')->fetchAll(PDO::FETCH_ASSOC),'name');
$fields=array('name','username','password','accept','ps','addtime');
$values=array($db,$user,$pass,'127.0.0.1',$ps,date('Y-m-d H:i:s'));
if(in_array('pid',$cols,true)){ $fields[]='pid'; $values[]=$pid; }
if(in_array('sid',$cols,true)){ $fields[]='sid'; $values[]=0; }
if(in_array('db_type',$cols,true)){ $fields[]='db_type'; $values[]=0; }
if(in_array('conn_config',$cols,true)){ $fields[]='conn_config'; $values[]='{}'; }
if(in_array('type',$cols,true)){ $fields[]='type'; $values[]='MySQL'; }
$sql='INSERT INTO databases ('.implode(',',array_map(function($c){return '"'.str_replace('"','""',$c).'"';},$fields)).') VALUES ('.implode(',',array_fill(0,count($fields),'?')).')';
$p->prepare($sql)->execute($values);
echo "PASS\\n".$pass;`,
    30000
  )
  const matched = result.match(/PASS\r?\n([^\r\n]+)/)
  if (!matched || !matched[1].trim()) throw new Error(result.slice(0, 160) || '宝塔添加数据库失败')
  return { username, password: matched[1].trim() }
}

function prepareEmptyDatabase(phpExe: string, rootPass: string, database: string, account: { username: string; password: string }): void {
  const name = database.replace(/[^a-zA-Z0-9_]/g, '')
  if (!name) throw new Error('库名不合法')
  runPhp(
    phpExe,
    `<?php
$db=${JSON.stringify(name)};
$user=${JSON.stringify(account.username)};
$pass=${JSON.stringify(account.password)};
$root=${JSON.stringify(rootPass)};
$pdo=new PDO('mysql:host=127.0.0.1;port=3306;charset=utf8','root',$root);
$pdo->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);
$pdo->exec('DROP DATABASE IF EXISTS \`'.$db.'\`');
$pdo->exec('CREATE DATABASE \`'.$db.'\` DEFAULT CHARACTER SET utf8 COLLATE utf8_general_ci');
foreach(array('localhost','127.0.0.1') as $host){
  try { $pdo->exec("DROP USER '".$user."'@'".$host."'"); } catch (Throwable $e) {}
  $pdo->exec("CREATE USER '".$user."'@'".$host."' IDENTIFIED BY ".$pdo->quote($pass));
  $pdo->exec("GRANT ALL PRIVILEGES ON \`".$db."\`.* TO '".$user."'@'".$host."'");
}
$pdo->exec('FLUSH PRIVILEGES');`,
    30000
  )
}

// 已经装过的站，站点记录里没有后台密码时：重置 admin 密码并记下来，开发检测才能登录后台
function ensureAdminAccess(site: LocalSiteRecord, phpExe: string): string {
  const saved = readLocalSite()
  if (saved?.root === site.root && saved.adminPass) return ''
  const db = readDatabaseAccount(site.root)
  if (!db) return ''
  const pass = dbPassword()
  const salt = randomAlpha(6)
  const out = runPhp(
    phpExe,
    `<?php
$pdo=new PDO('mysql:host=127.0.0.1;port=3306;dbname=${phpQuote(db.database)};charset=utf8','${phpQuote(db.username)}','${phpQuote(db.password)}');
$st=$pdo->prepare('UPDATE fa_admin SET password=?,salt=?,loginfailure=0 WHERE username=?');
$st->execute(array(md5(md5('${pass}').'${salt}'),'${salt}','${ADMIN_USER}'));
echo $st->rowCount();`
  )
  if (out !== '1') return ''
  writeLocalSite({ ...(saved?.root === site.root ? saved : site), ...site, adminUser: ADMIN_USER, adminPass: pass, adminEntry: adminEntry(site.root) })
  return `站点记录里没有后台密码，已重置：账号 ${ADMIN_USER} / ${pass}。`
}

export async function installFastAdmin(site: LocalSiteRecord, env: EnvInfo, phpExe: string): Promise<string> {
  if (exists(lockFile(site.root)) || readDatabaseAccount(site.root)) {
    const account = panelDbAccount(env, phpExe, dbNameOf(site.host))
    if (account) {
      writeDatabasePhp(site.root, {
        hostname: '127.0.0.1',
        hostport: '3306',
        database: dbNameOf(site.host),
        username: account.username,
        password: account.password,
        prefix: 'fa_'
      })
    }
    const reset = ensureAdminAccess(site, phpExe)
    const access = siteAdminAccess(site.root, site.host)
    return `网站已经安装过。后台 ${access.adminUrl}${reset ? `。${reset}` : ''}`
  }
  if (
    !exists(path.join(site.root, 'thinkphp', 'base.php')) ||
    !exists(path.join(site.root, 'vendor', 'autoload.php')) ||
    !exists(path.join(site.root, 'public', 'assets', 'libs', 'jquery'))
  ) {
    throw new Error('站点里还没有官网完整包的框架或前端资源。请重新下载源码。')
  }
  const mysqlPass = await probeMysqlPassword(phpExe, env.installPath)
  const database = dbNameOf(site.host)
  silenceDeprecations(site.root)
  const account = ensureBaotaDatabase(env, phpExe, mysqlPass, database, site)
  if (account.username === 'root') throw new Error('宝塔里没有这个库的账号，站点不能用 root 连接')
  if (databaseTableCount(phpExe, mysqlPass, database) > 0) {
    writeDatabasePhp(site.root, {
      hostname: '127.0.0.1',
      hostport: '3306',
      database,
      username: account.username,
      password: account.password,
      prefix: 'fa_'
    })
    const lock = lockFile(site.root)
    fs.mkdirSync(path.dirname(lock), { recursive: true })
    if (!exists(lock)) fs.writeFileSync(lock, '1')
    const reset = ensureAdminAccess(site, phpExe)
    const entry = adminEntry(site.root)
    return `库还在，没有重新安装。后台 http://${site.host}/${entry}/index/login${reset ? `。${reset}` : ''}`
  }
  prepareEmptyDatabase(phpExe, mysqlPass, database, account)
  const adminPassword = dbPassword()
  const posted = await postInstall(site.host, {
    mysqlHostname: '127.0.0.1',
    mysqlHostport: '3306',
    mysqlUsername: 'root',
    mysqlPassword: mysqlPass,
    mysqlDatabase: database,
    mysqlPrefix: 'fa_',
    adminUsername: ADMIN_USER,
    adminPassword,
    adminPasswordConfirmation: adminPassword,
    adminEmail: ADMIN_EMAIL,
    siteName: siteNameOf(site)
  })
  if (!posted.code) throw new Error(posted.msg || '官方安装没有完成')
  if (!exists(lockFile(site.root))) throw new Error('安装跑完了，但没有 install.lock')
  applyEnvToDatabase(site.root)
  writeDatabasePhp(site.root, {
    hostname: '127.0.0.1',
    hostport: '3306',
    database,
    username: account.username,
    password: account.password,
    prefix: 'fa_'
  })
  const written = readDatabaseAccount(site.root)
  if (!written || written.username !== account.username || written.password !== account.password) {
    throw new Error('站点数据库账号没有写成宝塔里的账号')
  }
  let entry = posted.data?.adminName || ''
  if (!entry || entry.toLowerCase() === 'admin.php') {
    const adminPhp = path.join(site.root, 'public', 'admin.php')
    const fromDisk = adminEntry(site.root)
    if (fromDisk.toLowerCase() !== 'admin.php') entry = fromDisk
    else if (exists(adminPhp)) {
      entry = `${randomAlpha(10)}.php`
      fs.renameSync(adminPhp, path.join(site.root, 'public', entry))
    } else entry = fromDisk
  }
  writeLocalSite({ ...(readLocalSite() || site), ...site, adminUser: ADMIN_USER, adminPass: adminPassword, adminEntry: entry })
  const adminUrl = `http://${site.host}/${entry}/index/login`
  try {
    await shell.openExternal(adminUrl)
  } catch {
    /* 打不开浏览器时，地址仍写在提示里 */
  }
  return `已安装。后台 ${adminUrl}，账号 ${ADMIN_USER} / ${adminPassword}。`
}
