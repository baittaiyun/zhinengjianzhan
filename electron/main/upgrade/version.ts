import fs from 'fs'
import path from 'path'
import { app } from 'electron'

/** 软件自己的版本号：安装包里的 version.json 优先，没有就用 package.json 的。 */
export function currentVersion(): string {
  const files = [path.join(app.getAppPath(), 'version.json'), path.join(process.cwd(), 'version.json')]
  for (const file of files) {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as { version?: string }
      if (raw.version && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(raw.version)) return raw.version
    } catch {
      /* 下一处 */
    }
  }
  return /^\d+\.\d+\.\d+$/.test(app.getVersion()) ? app.getVersion() : '0.0.0'
}
