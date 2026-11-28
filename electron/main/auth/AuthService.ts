import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { app } from 'electron'
import { ENTITLE_PUBLIC_KEY } from './entitle-public'
import { siteCapForPlan } from '../../../src/shared/plan-quota'
import { isTrialEnded } from '../../../src/shared/trial'
import { accountDir, accountFile } from './userScope'
import { lock, readVaultText, restore, unlock, writeVaultText } from './VaultService'
import { currentVersion } from '../upgrade/version'

/** 登录先问柏态云归属，再进对应站点。头像和昵称写在本机。 */

export type StubUser = {
  name: string
  phone: string
  plan: string
  expire: string
  avatar?: string | null
  /** 后台登录以后下发；有值就不再用本机套餐表。null = 不限 */
  siteLimit?: number | null
  expireAt?: number
  issued?: number
  sign?: string
}

export type ProfileUpdate = {
  name?: string
  avatar?: string | null
  password?: string
}

let session: StubUser | null = null
let desk: { api: string; token: string } | null = null

const SLIP = [159, 4, 194, 235, 105, 205, 95, 153, 236, 109, 128, 94, 212, 239, 99, 158, 4, 152, 248, 117, 154]
const PIN = [247, 112, 182, 155, 26]
const MARK = '04c6c5f10abc006874be686b'

export function deskLink(): { api: string; token: string } | null {
  recall()
  return desk ? { ...desk } : null
}

export function platformOrigin(): string {
  const origin = SLIP.map((n, i) => String.fromCharCode(n ^ PIN[i % PIN.length])).join('')
  const mark = crypto.createHash('sha256').update('jz|' + origin).digest('hex').slice(0, 24)
  if (mark !== MARK) throw new Error('软件文件不完整，请重新安装建站智脑')
  return (devPlatform() || origin).replace(/\/$/, '')
}

/** 本地开发专用：项目根目录的 jz-dev.local.json，不进安装包，打包后也不读。 */
function devPlatform(): string {
  if (app.isPackaged) return ''
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'jz-dev.local.json'), 'utf8')) as { platform?: unknown }
    const url = String(raw.platform || '').trim()
    return /^https?:\/\//i.test(url) ? url : ''
  } catch {
    return ''
  }
}

async function callApi(url: string, body: Record<string, string> | null, token = '') {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Jz-App-Version': currentVersion(),
      ...(token ? { 'Jz-Token': token } : {})
    },
    body: body ? new URLSearchParams(body).toString() : undefined
  })
  const json = (await res.json()) as { code?: number; msg?: string; data?: Record<string, unknown> }
  if (Number(json.code) !== 1) throw new Error(json.msg || '请求失败')
  return json.data || {}
}

function limitText(limit: number | null | undefined): string {
  if (limit === null || limit === undefined) return ''
  return String(limit)
}

/** 检查更新时带给柏态云的套餐凭证，平台验签后认出是谁、记下版本。没登录返回空。 */
export function upgradeTicket(): Record<string, string> {
  recall()
  if (!session?.sign || !session.issued) return {}
  return {
    phone: session.phone,
    expire_at: String(session.expireAt || 0),
    issued: String(session.issued),
    plan_name: session.plan,
    site_limit: limitText(session.siteLimit),
    sign: session.sign
  }
}

function formatExpire(expireAt: number, name: string): string {
  if (!expireAt) return ''
  const date = new Date(expireAt * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  if (name === '体验' || name === '体验已结束') {
    return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  }
  return day
}

function ticketOk(phone: string, planName: string, expireAt: number, issued: number, siteLimit: number | null | undefined, sign: string): boolean {
  if (!sign || !issued) return false
  if (Math.abs(Date.now() / 1000 - issued) > 600) return false
  const plain = [phone, String(expireAt), String(issued), planName, limitText(siteLimit)].join('\n') + '\n'
  try {
    const verify = crypto.createVerify('RSA-SHA256')
    verify.update(plain)
    verify.end()
    return verify.verify(ENTITLE_PUBLIC_KEY, sign, 'base64')
  } catch {
    return false
  }
}

function asUser(data: Record<string, unknown>, phone: string): StubUser {
  const plan = (data.plan || {}) as {
    name?: string
    expire_at?: number
    issued?: number
    siteLimit?: number | null
    sign?: string
  }
  const userPhone = String(data.phone || phone)
  const planName = String(plan.name || '')
  const expireAt = Number(plan.expire_at || 0)
  const issued = Number(plan.issued || 0)
  const sign = String(plan.sign || '')
  const closed: StubUser = {
    name: String(data.nickname || '用户'),
    phone: userPhone,
    plan: '未开通',
    expire: '',
    siteLimit: 0,
    expireAt: 0,
    issued: 0,
    sign: ''
  }
  if (userPhone !== phone.trim()) return closed
  if (!ticketOk(userPhone, planName, expireAt, issued, plan.siteLimit, sign)) return closed
  return {
    name: String(data.nickname || '用户'),
    phone: userPhone,
    plan: planName || '未开通',
    expire: formatExpire(expireAt, planName),
    siteLimit: plan.siteLimit === undefined ? null : plan.siteLimit,
    expireAt,
    issued,
    sign
  }
}

type SavedProfile = { name?: string; avatar?: string | null }

function profilePath(): string {
  return accountFile('profile.json')
}

function readSaved(): SavedProfile {
  try {
    const text = readVaultText(profilePath())
    if (!text) return {}
    const raw = JSON.parse(text) as SavedProfile
    if (!raw || typeof raw !== 'object') return {}
    const saved: SavedProfile = {}
    if (typeof raw.name === 'string') saved.name = raw.name
    if ('avatar' in raw) saved.avatar = raw.avatar ?? null
    return saved
  } catch {
    return {}
  }
}

function writeSaved(user: StubUser): void {
  const prev = readSaved()
  const next: SavedProfile = {
    ...prev,
    name: user.name,
    avatar: user.avatar ?? null
  }
  accountDir()
  writeVaultText(profilePath(), JSON.stringify(next))
}

type DeskFile = { api: string; token: string; user: StubUser }

function deskPath(): string {
  return path.join(app.getPath('userData'), 'desk-session.json')
}

function remember(): void {
  if (!desk || !session) return
  const file: DeskFile = { api: desk.api, token: desk.token, user: session }
  fs.mkdirSync(app.getPath('userData'), { recursive: true })
  fs.writeFileSync(deskPath(), JSON.stringify(file), 'utf-8')
}

function recall(): void {
  if (session && desk) return
  try {
    const raw = JSON.parse(fs.readFileSync(deskPath(), 'utf-8')) as DeskFile
    if (!raw?.api || !raw.token || !raw.user) return
    const saved = raw.user
    if (!ticketOk(saved.phone, saved.plan, Number(saved.expireAt || 0), Number(saved.issued || 0), saved.siteLimit, String(saved.sign || ''))) {
      desk = null
      session = null
      fs.unlinkSync(deskPath())
      return
    }
    desk = { api: raw.api, token: raw.token }
    session = saved
    if (!restore()) {
      session = null
      desk = null
      fs.unlinkSync(deskPath())
    }
  } catch {
    desk = null
    session = null
  }
}

export const AuthService = {
  async login(phone: string, password: string): Promise<StubUser> {
    const text = phone.trim()
    if (!/^1\d{10}$/.test(text)) throw new Error('请输入 11 位手机号')
    if (password.length < 6) throw new Error('请输入密码')
    const where = await callApi(platformOrigin() + '/api/jz/auth/locate', { phone: text })
    const api = where.owner === 'agent' ? String(where.api || '').replace(/\/$/, '') : platformOrigin()
    if (!api) throw new Error('这个账号的站点还没有域名')
    const data = await callApi(api + '/api/jz/auth/login', { phone: text, password })
    lock()
    desk = { api, token: String(data.token || '') }
    session = { ...asUser(data, text) }
    try {
      unlock(password)
    } catch (err) {
      session = null
      desk = null
      throw err
    }
    const saved = readSaved()
    if (saved.name?.trim()) session.name = saved.name.trim()
    if ('avatar' in saved) session.avatar = saved.avatar ?? null
    remember()
    return session
  },
  /** 代理后台改过套餐后，不用重新登录也能拿到新套餐。 */
  async refreshPlan(): Promise<StubUser | null> {
    recall()
    if (!desk || !session) return session
    const link = desk
    const phone = session.phone
    const data = await callApi(link.api + '/api/jz/auth/me', null, link.token)
    if (!session || desk !== link || session.phone !== phone) return session
    const next = asUser(data, phone)
    session = { ...next, name: session.name, avatar: session.avatar }
    remember()
    return { ...session }
  },
  async plans() {
    recall()
    if (!desk) throw new Error('请先登录')
    return callApi(desk.api + '/api/jz/plan/index', null, desk.token)
  },
  async buy(planId: number) {
    recall()
    if (!desk) throw new Error('请先登录')
    return callApi(desk.api + '/api/jz/pay/create', { plan_id: String(planId) }, desk.token)
  },
  logout(): void {
    lock()
    session = null
    desk = null
    try {
      fs.unlinkSync(deskPath())
    } catch {
      /* 没有会话文件 */
    }
  },
  session(): StubUser | null {
    recall()
    return session
  },
  updateProfile(payload: ProfileUpdate): StubUser | null {
    if (!session) return null
    if (typeof payload.name === 'string' && payload.name.trim()) {
      session.name = payload.name.trim()
    }
    if ('avatar' in payload) {
      session.avatar = payload.avatar ?? null
    }
    if (payload.password) {
      // stub：未持久化密码，仅表示用户提交了修改
    }
    writeSaved(session)
    remember()
    return { ...session }
  },
  /** 体验从登录带回的到期时间起算。到点后即使还停在软件里，也不再当作体验中。 */
  trialEnded(): boolean {
    return isTrialEnded(this.session())
  },
  /** 站点上限：登录字段优先，否则按套餐名读本机兜底表。 */
  siteCap(): number | null {
    const user = session
    if (user && this.trialEnded()) return 0
    if (user && user.siteLimit !== undefined) return user.siteLimit
    return siteCapForPlan(user?.plan || '未开通')
  },
  planName(): string {
    if (this.trialEnded()) return '体验已结束'
    return session?.plan || '未开通'
  }
}
