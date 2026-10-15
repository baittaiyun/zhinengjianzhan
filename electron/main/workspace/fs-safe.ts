import fs from 'fs'
import path from 'path'
import { readVaultText } from '../auth/VaultService'

export function resolveInWorkspace(workspace: string, rel: string): string {
  const root = path.resolve(workspace)
  const target = path.resolve(root, rel)
  const prefix = root.endsWith(path.sep) ? root : root + path.sep
  if (target !== root && !target.startsWith(prefix)) {
    throw new Error('路径超出工作区')
  }
  return target
}

const SEALED = Buffer.from('JZV1')
const SKIP_REPAIR = new Set(['vendor', 'runtime', 'node_modules', '.git'])

function readPlainFile(file: string): string {
  const raw = fs.readFileSync(file)
  if (raw.length >= 4 && raw.subarray(0, 4).equals(SEALED)) {
    const text = readVaultText(file)
    if (text === null) throw new Error('请先登录后再打开这个文件')
    fs.writeFileSync(file, text, 'utf-8')
    return text
  }
  return raw.toString('utf-8')
}

/** 编辑器曾经把站点文件加密。打开开发前把这些文件改回明文，网站才能跑。 */
export function repairSealedWorkspace(workspace: string): string[] {
  const root = path.resolve(workspace)
  const fixed: string[] = []
  const walk = (dir: string) => {
    let names: string[] = []
    try {
      names = fs.readdirSync(dir)
    } catch {
      return
    }
    for (const name of names) {
      if (name.startsWith('.')) continue
      const full = path.join(dir, name)
      let stat: fs.Stats
      try {
        stat = fs.statSync(full)
      } catch {
        continue
      }
      if (stat.isDirectory()) {
        if (SKIP_REPAIR.has(name)) continue
        walk(full)
        continue
      }
      let raw: Buffer
      try {
        raw = fs.readFileSync(full)
      } catch {
        continue
      }
      if (raw.length < 4 || !raw.subarray(0, 4).equals(SEALED)) continue
      const text = readVaultText(full)
      if (text === null) continue
      fs.writeFileSync(full, text, 'utf-8')
      fixed.push(path.relative(root, full).replace(/\\/g, '/'))
    }
  }
  if (fs.existsSync(root)) walk(root)
  return fixed
}

export function readWorkspaceFile(workspace: string, rel: string): string {
  const file = resolveInWorkspace(workspace, rel)
  if (!fs.existsSync(file)) throw new Error('NOT_FOUND')
  const stat = fs.statSync(file)
  if (!stat.isFile()) throw new Error('不是文件')
  return readPlainFile(file)
}

export function writeWorkspaceFile(workspace: string, rel: string, content: string): string {
  const file = resolveInWorkspace(workspace, rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, 'utf-8')
  return path.relative(workspace, file).replace(/\\/g, '/')
}
