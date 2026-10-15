import { app, BrowserWindow, Menu, nativeImage } from 'electron'
import fs from 'fs'
import path from 'path'
import { PRODUCT_NAME } from './product'
import { registerIpc } from './ipc/register'
import { getMainWindow, setMainWindow } from './win'
import { winTrace } from './winTrace'

if (app.isPackaged && !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const mainWindow = getMainWindow()
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })
}

function preloadPath(): string {
  const dir = path.join(__dirname, '../preload')
  const mjs = path.join(dir, 'index.mjs')
  const js = path.join(dir, 'index.js')
  return fs.existsSync(mjs) ? mjs : js
}

function iconPath(): string {
  const base = app.isPackaged
    ? path.join(process.resourcesPath, 'resources')
    : path.join(app.getAppPath(), 'resources')
  return path.join(base, 'logo.png')
}

function createWindow(): void {
  const iconFile = iconPath()
  const icon = fs.existsSync(iconFile) ? nativeImage.createFromPath(iconFile) : nativeImage.createEmpty()
  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 860,
    minWidth: 1280,
    minHeight: 680,
    title: PRODUCT_NAME,
    icon: icon.isEmpty() ? undefined : icon,
    frame: false,
    autoHideMenuBar: true,
    show: false,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: preloadPath(),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    }
  })
  setMainWindow(mainWindow)
  for (const name of ['focus', 'blur', 'maximize', 'unmaximize', 'minimize', 'restore'] as const) {
    mainWindow.on(name as 'focus', () => winTrace(`window ${name}`))
  }
  Menu.setApplicationMenu(null)
  mainWindow.on('ready-to-show', () => mainWindow.show())

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  if (process.env.JZ_RUN_PROTO === '1') {
    const { openSiteSession } = await import('./agent/buildSession')
    const { startProtoChat } = await import('./build/ProtoDesignService')
    openSiteSession(process.env.JZ_SITE_ID || 's-mue3s1ep5gj3')
    try {
      const result = await startProtoChat()
      console.log('[proto-run] 结束', result.html.length)
    } catch (error) {
      console.error('[proto-run] 失败', error instanceof Error ? error.message : error)
    }
    app.exit(0)
    return
  }
  registerIpc()
  createWindow()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
