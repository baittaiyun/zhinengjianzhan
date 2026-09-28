import { app } from 'electron'
import fs from 'fs'
import path from 'path'

export function imageGenLogPath(): string {
  return path.join(app.getPath('userData'), 'image-gen.log')
}

export function imageGenNote(line: string): void {
  const text = `${new Date().toISOString()} ${line}\n`
  console.log(line)
  fs.mkdirSync(path.dirname(imageGenLogPath()), { recursive: true })
  fs.appendFileSync(imageGenLogPath(), text)
}
