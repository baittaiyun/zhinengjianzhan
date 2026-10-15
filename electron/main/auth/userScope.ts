import fs from 'fs'
import path from 'path'
import { app } from 'electron'
import { AuthService } from './AuthService'

/** 当前登录手机号。未登录或号码不完整时为空，调用方落到独立目录，不读别的账号。 */
export function accountKey(): string {
  const phone = String(AuthService.session()?.phone || '').replace(/\D/g, '')
  return /^1\d{10}$/.test(phone) ? phone : ''
}

export function accountDir(): string {
  const key = accountKey() || '_signedout'
  const dir = path.join(app.getPath('userData'), 'accounts', key)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function accountFile(name: string): string {
  return path.join(accountDir(), name)
}
