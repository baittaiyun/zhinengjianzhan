import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { safeStorage } from 'electron'
import { accountDir, accountKey } from './userScope'

const FILE_MAGIC = Buffer.from('JZV1')
const SEAL_MAGIC = Buffer.from('JZS1')
const SKIP = new Set(['vault.seal', 'session.key'])

let dataKey: Buffer | null = null
let bound = ''

function scryptKey(password: string, salt: Buffer): Buffer {
  return crypto.scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 })
}

function makeSeal(key: Buffer, password: string): Buffer {
  const salt = crypto.randomBytes(16)
  const iv = crypto.randomBytes(12)
  const kek = scryptKey(password, salt)
  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', kek, iv)
    const enc = Buffer.concat([cipher.update(key), cipher.final()])
    const tag = cipher.getAuthTag()
    return Buffer.concat([SEAL_MAGIC, salt, iv, tag, enc])
  } finally {
    kek.fill(0)
  }
}

function openSeal(blob: Buffer, password: string): Buffer {
  if (blob.length < 4 + 16 + 12 + 16 || !blob.subarray(0, 4).equals(SEAL_MAGIC)) {
    throw new Error('本机数据无法打开')
  }
  const salt = blob.subarray(4, 20)
  const iv = blob.subarray(20, 32)
  const tag = blob.subarray(32, 48)
  const enc = blob.subarray(48)
  const kek = scryptKey(password, salt)
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', kek, iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(enc), decipher.final()])
  } catch {
    throw new Error('本机数据无法用这个密码打开')
  } finally {
    kek.fill(0)
  }
}

function isSealed(blob: Buffer): boolean {
  return blob.length >= 4 && blob.subarray(0, 4).equals(FILE_MAGIC)
}

function unlocked(): boolean {
  return Boolean(dataKey && bound && bound === accountKey())
}

function sealBytes(plain: Buffer): Buffer {
  if (!dataKey || !unlocked()) throw new Error('请先登录')
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', dataKey, iv)
  const enc = Buffer.concat([cipher.update(plain), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([FILE_MAGIC, iv, tag, enc])
}

function openBytes(blob: Buffer): Buffer {
  if (!dataKey || !unlocked()) throw new Error('请先登录')
  if (!isSealed(blob) || blob.length < 4 + 12 + 16) return blob
  const iv = blob.subarray(4, 16)
  const tag = blob.subarray(16, 32)
  const enc = blob.subarray(32)
  const decipher = crypto.createDecipheriv('aes-256-gcm', dataKey, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(enc), decipher.final()])
}

function writeSessionKey(key: Buffer): void {
  if (!safeStorage.isEncryptionAvailable()) return
  const enc = safeStorage.encryptString(key.toString('base64'))
  fs.writeFileSync(path.join(accountDir(), 'session.key'), enc)
}

function sealPlaintextTree(dir: string): void {
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      sealPlaintextTree(full)
      continue
    }
    if (SKIP.has(entry.name)) continue
    const raw = fs.readFileSync(full)
    if (!isSealed(raw)) writeVaultBuffer(full, raw)
  }
}

function hold(key: Buffer): void {
  if (dataKey && dataKey !== key) dataKey.fill(0)
  dataKey = key
  bound = accountKey()
  sealPlaintextTree(accountDir())
}

/** 用刚登录成功的密码解开当前手机号的数据。磁盘上的文件保持加密。 */
export function unlock(password: string): void {
  const sealPath = path.join(accountDir(), 'vault.seal')
  let key: Buffer
  if (fs.existsSync(sealPath)) {
    key = openSeal(fs.readFileSync(sealPath), password)
    if (key.length !== 32) {
      key.fill(0)
      throw new Error('本机数据无法打开')
    }
  } else {
    key = crypto.randomBytes(32)
    fs.writeFileSync(sealPath, makeSeal(key, password))
  }
  hold(key)
  writeSessionKey(key)
}

/** 软件还记着这个号的登录时，用本机保存的钥匙解开，不必再输一次密码。 */
export function restore(): boolean {
  if (unlocked()) return true
  const phone = accountKey()
  if (!phone || !safeStorage.isEncryptionAvailable()) return false
  const file = path.join(accountDir(), 'session.key')
  if (!fs.existsSync(file)) return false
  try {
    const b64 = safeStorage.decryptString(fs.readFileSync(file))
    const key = Buffer.from(b64, 'base64')
    if (key.length !== 32) {
      key.fill(0)
      return false
    }
    hold(key)
    return true
  } catch {
    return false
  }
}

/** 退出或换号：丢掉内存里的钥匙，并删掉本机自动解开用的那一份。密码封套留着。 */
export function lock(): void {
  const phone = accountKey()
  if (phone) {
    try {
      fs.unlinkSync(path.join(accountDir(), 'session.key'))
    } catch {
      /* 没有自动解开的钥匙 */
    }
  }
  if (dataKey) dataKey.fill(0)
  dataKey = null
  bound = ''
}

export function readVaultBuffer(file: string): Buffer | null {
  if (!fs.existsSync(file)) return null
  if (!unlocked()) return null
  const raw = fs.readFileSync(file)
  try {
    if (!isSealed(raw)) {
      writeVaultBuffer(file, raw)
      return raw
    }
    return openBytes(raw)
  } catch {
    return null
  }
}

export function readVaultText(file: string): string | null {
  const buf = readVaultBuffer(file)
  return buf ? buf.toString('utf-8') : null
}

export function writeVaultBuffer(file: string, plain: Buffer): void {
  if (!unlocked()) throw new Error('请先登录')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, sealBytes(plain))
}

export function writeVaultText(file: string, text: string): void {
  writeVaultBuffer(file, Buffer.from(text, 'utf-8'))
}

/** 给存档拆页用的副本。调用方不得打印。 */
export function vaultDataKey(): Buffer | null {
  if (!dataKey || !unlocked()) return null
  return Buffer.from(dataKey)
}

export function appendVaultText(file: string, text: string): void {
  const prev = readVaultText(file) || ''
  writeVaultText(file, prev + text)
}
