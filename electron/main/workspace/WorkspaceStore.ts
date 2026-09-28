import fs from 'fs'
import path from 'path'
import { app } from 'electron'

let workspacePath: string | null = null

/** 当前站点工程目录；未接 SiteService 前用 userData 下默认目录 */
export function getDevWorkspaceRoot(): string {
  if (workspacePath) return workspacePath
  const root = path.join(app.getPath('userData'), 'dev-workspace', 'default')
  fs.mkdirSync(root, { recursive: true })
  workspacePath = root
  return root
}

export function setDevWorkspaceRoot(dir: string): void {
  workspacePath = dir
  fs.mkdirSync(dir, { recursive: true })
}
