import { execFile } from 'child_process'
import fs from 'fs'
import path from 'path'
import { promisify } from 'util'
import { resourcesRoot } from '../resourcesPath'

const execFileAsync = promisify(execFile)
const PACKAGE = 'jzcms-1.0.0.zip'
const PHP_ARGS = ['-d', 'display_errors=stderr', '-d', 'error_reporting=E_ALL&~E_DEPRECATED&~E_NOTICE&~E_WARNING']

export function jzcmsInstalled(root: string): boolean {
  return fs.existsSync(path.join(root, 'addons', 'jzcms', 'tools', 'schema.php'))
}

async function runTool(root: string, phpExe: string, args: string[], timeout = 120000): Promise<{ ok: boolean; out: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(phpExe, [...PHP_ARGS, ...args], { cwd: root, timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 })
    return { ok: true, out: `${stdout}${stderr}`.trim() }
  } catch (error) {
    const e = error as { stdout?: string; stderr?: string; message?: string }
    return { ok: false, out: `${e.stdout || ''}${e.stderr || ''}`.trim() || String(e.message || error) }
  }
}

/**
 * 把程序自带的 jzcms 插件解压到站点 addons/jzcms 并执行安装；已装过就执行升级
 */
export async function ensureJzcms(root: string, phpExe: string): Promise<{ ok: boolean; note: string }> {
  const zip = path.join(resourcesRoot(), 'jzcms', PACKAGE)
  if (!fs.existsSync(zip)) return { ok: false, note: `程序里缺少 resources/jzcms/${PACKAGE}` }
  const dest = path.join(root, 'addons', 'jzcms')
  const upgrade = jzcmsInstalled(root)
  fs.mkdirSync(dest, { recursive: true })
  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${dest.replace(/'/g, "''")}' -Force`],
      { timeout: 120000, windowsHide: true }
    )
  } catch (error) {
    return { ok: false, note: `jzcms 解压失败：${error instanceof Error ? error.message : String(error)}` }
  }
  const action = upgrade ? 'upgrade' : 'install'
  const run = await runTool(root, phpExe, [path.join('addons', 'jzcms', 'tools', 'install.php'), action])
  if (!run.ok || !run.out.includes(`jzcms ${action} ok`)) return { ok: false, note: `jzcms ${action === 'install' ? '安装' : '升级'}失败：${run.out.slice(-400)}` }
  return { ok: true, note: upgrade ? 'jzcms 已升级。' : 'jzcms 已安装，后台「网站内容」可用。' }
}

/**
 * 导入站点结构清单（模型、字段、栏目、内容、表单、站点设置、页面文本）。清单有错时一条都不写，out 是错误原文
 */
export async function importSiteSchema(root: string, phpExe: string, manifest: string): Promise<{ ok: boolean; out: string }> {
  if (!jzcmsInstalled(root)) return { ok: false, out: '站点还没装 jzcms' }
  if (!fs.existsSync(manifest)) return { ok: false, out: `没找到清单 ${manifest}` }
  const run = await runTool(root, phpExe, [path.join('addons', 'jzcms', 'tools', 'schema.php'), manifest])
  return { ok: run.ok && run.out.includes('清单已导入'), out: run.out }
}
