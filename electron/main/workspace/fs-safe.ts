import fs from 'fs'
import path from 'path'

export function resolveInWorkspace(workspace: string, rel: string): string {
  const root = path.resolve(workspace)
  const target = path.resolve(root, rel)
  const prefix = root.endsWith(path.sep) ? root : root + path.sep
  if (target !== root && !target.startsWith(prefix)) {
    throw new Error('路径超出工作区')
  }
  return target
}

export function readWorkspaceFile(workspace: string, rel: string, maxBytes = 200_000): string {
  const file = resolveInWorkspace(workspace, rel)
  if (!fs.existsSync(file)) throw new Error('NOT_FOUND')
  const stat = fs.statSync(file)
  if (!stat.isFile()) throw new Error('不是文件')
  if (stat.size > maxBytes) throw new Error(`文件过大（>${maxBytes} 字节）`)
  return fs.readFileSync(file, 'utf-8')
}

export function writeWorkspaceFile(workspace: string, rel: string, content: string): string {
  const file = resolveInWorkspace(workspace, rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, 'utf-8')
  return path.relative(workspace, file).replace(/\\/g, '/')
}
