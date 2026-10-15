import { app } from 'electron'
import fs from 'fs'
import path from 'path'

function stamp(): string {
  const d = new Date()
  const pad = (n: number, w = 2): string => String(n).padStart(w, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
}

export function winTrace(line: string): void {
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'titlebar.log'), `${stamp()} ${line}\n`)
  } catch {
    // 记录失败不影响窗口操作
  }
}
