import path from 'path'
import { createRequire } from 'module'

/**
 * 程序 resources 根：打包后为 process.resourcesPath/resources，开发为 app.getAppPath()/resources。
 * JZ_RESOURCES_ROOT：仅供沙箱/未打包开发覆盖 resources 根；生产（app.isPackaged）忽略该变量，等价旧行为。
 */
export function resourcesRoot(): string {
  const require = createRequire(import.meta.url)
  let packaged = false
  let appPath = ''
  try {
    const { app } = require('electron') as typeof import('electron')
    packaged = !!app.isPackaged
    appPath = app.getAppPath()
  } catch {
    // 沙箱 esbuild 将 electron 外部化时：无 app，允许钩子
    if (process.env.JZ_RESOURCES_ROOT) return process.env.JZ_RESOURCES_ROOT
    throw new Error('resourcesRoot：无法加载 electron，且未设置 JZ_RESOURCES_ROOT')
  }
  // 门禁：仅未打包时允许环境变量改写，避免生产被外部 JZ_RESOURCES_ROOT 劫持
  if (!packaged && process.env.JZ_RESOURCES_ROOT) return process.env.JZ_RESOURCES_ROOT
  return packaged ? path.join(process.resourcesPath, 'resources') : path.join(appPath, 'resources')
}
