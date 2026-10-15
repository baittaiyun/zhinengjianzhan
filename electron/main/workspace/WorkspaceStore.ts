import fs from 'fs'
import path from 'path'
import { accountDir, accountKey } from '../auth/userScope'

let workspacePath: string | null = null
let boundAccount = ''

/** 当前账号的工程目录。换登录手机号后不再沿用上一个账号的目录。 */
export function getDevWorkspaceRoot(): string {
  const key = accountKey() || '_signedout'
  if (workspacePath && boundAccount === key) return workspacePath
  boundAccount = key
  const root = path.join(accountDir(), 'dev-workspace')
  fs.mkdirSync(root, { recursive: true })
  workspacePath = root
  return root
}

export function setDevWorkspaceRoot(dir: string): void {
  boundAccount = accountKey() || '_signedout'
  workspacePath = dir
  fs.mkdirSync(dir, { recursive: true })
}
