import crypto from 'crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { BrowserWindow } from 'electron'
import { accountDir } from '../auth/userScope'
import { readVaultBuffer, readVaultText, writeVaultBuffer, writeVaultText } from '../auth/VaultService'
import { peekSiteSession } from '../agent/buildSession'
import { isDeliverablePrototypeHtml, isStubPrototypeHtml } from '../../../src/utils/protoHtmlValid'

function shotPath(id: string): string {
  return path.join(accountDir(), 'sites', id, 'card.png')
}

function stampPath(id: string): string {
  return `${shotPath(id)}.stamp`
}

function homeHtml(id: string): string {
  const session = peekSiteSession(id)
  const pages = session.prototypePages || []
  const home = pages.find((page) => page.name === '首页') || pages[0]
  let html = home?.html || session.prototypeHtml || ''
  if (!html.includes('<')) {
    const name = home?.file && /^[a-z0-9]+(?:-[a-z0-9]+)*\.html$/i.test(home.file) ? home.file : 'home.html'
    html = readVaultText(path.join(accountDir(), 'sites', id, 'proto-pages', name)) || ''
  }
  if (!html || isStubPrototypeHtml(html) || !isDeliverablePrototypeHtml(html)) return ''
  return html
}

export function cardShotDataUrl(id: string): string {
  const buf = readVaultBuffer(shotPath(id))
  if (!buf) return ''
  return `data:image/png;base64,${buf.toString('base64')}`
}

async function captureOnce(id: string, html: string): Promise<void> {
  const dest = shotPath(id)
  const src = path.join(os.tmpdir(), `jz-card-${id}-${Date.now()}.html`)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(src, html, 'utf-8')
  const win = new BrowserWindow({
    show: false,
    width: 1200,
    height: 750,
    skipTaskbar: true,
    webPreferences: { offscreen: true, sandbox: true, contextIsolation: true }
  })
  try {
    win.webContents.setFrameRate(20)
    const painted = new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 2500)
      win.webContents.once('paint', () => {
        clearTimeout(timer)
        setTimeout(resolve, 200)
      })
    })
    await win.loadFile(src)
    await painted
    const image = await win.webContents.capturePage()
    if (image.isEmpty()) return
    writeVaultBuffer(dest, image.resize({ width: 720 }).toPNG())
    writeVaultText(stampPath(id), crypto.createHash('sha1').update(html).digest('hex'))
  } finally {
    if (!win.isDestroyed()) win.destroy()
    fs.rmSync(src, { force: true })
  }
}

export async function refreshCardShots(ids: string[]): Promise<void> {
  for (const id of ids) {
    const html = homeHtml(id)
    if (!html) continue
    const stamp = crypto.createHash('sha1').update(html).digest('hex')
    if (fs.existsSync(shotPath(id)) && readVaultText(stampPath(id)) === stamp) {
      continue
    }
    try {
      await captureOnce(id, html)
    } catch {
      /* 截不到就继续用色块 */
    }
  }
}
