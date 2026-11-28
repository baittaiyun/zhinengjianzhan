import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'

export function agentsRoot(): string {
  const resources = app.isPackaged
    ? path.join(process.resourcesPath, 'resources')
    : path.join(app.getAppPath(), 'resources')
  return path.join(resources, 'agents')
}

/** 读取 resources/agents/ 下相对路径技能 md */
export function readAgentSkill(rel: string): string {
  const file = path.join(agentsRoot(), rel)
  if (!fs.existsSync(file)) return ''
  return fs.readFileSync(file, 'utf-8')
}
