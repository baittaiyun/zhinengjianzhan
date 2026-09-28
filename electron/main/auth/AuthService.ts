import fs from 'fs'
import path from 'path'
import { app } from 'electron'
import { siteCapForPlan } from '../../../src/shared/plan-quota'

/** stub：内存会话，未接运营后台 / 短信。头像和昵称写在本机，重启还在。 */

export type StubUser = {
  name: string
  phone: string
  plan: string
  expire: string
  avatar?: string | null
  /** 后台登录以后下发；有值就不再用本机套餐表。null = 不限 */
  siteLimit?: number | null
}

export type ProfileUpdate = {
  name?: string
  avatar?: string | null
  password?: string
}

let session: StubUser | null = null

const DEMO_USER: StubUser = {
  name: '小白',
  phone: '138****6620',
  plan: '专业版',
  expire: '2026-12-01'
}

type SavedProfile = { name?: string; avatar?: string | null }

function profilePath(): string {
  return path.join(app.getPath('userData'), 'profile.json')
}

function readSaved(): SavedProfile {
  try {
    const raw = JSON.parse(fs.readFileSync(profilePath(), 'utf-8')) as SavedProfile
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
  fs.mkdirSync(app.getPath('userData'), { recursive: true })
  fs.writeFileSync(profilePath(), JSON.stringify(next), 'utf-8')
}

function openSession(): StubUser {
  const saved = readSaved()
  const user: StubUser = { ...DEMO_USER }
  if (saved.name?.trim()) user.name = saved.name.trim()
  if ('avatar' in saved) user.avatar = saved.avatar ?? null
  return user
}

export const AuthService = {
  login(_phone: string): StubUser {
    session = openSession()
    return session
  },
  logout(): void {
    session = null
  },
  session(): StubUser | null {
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
    return { ...session }
  },
  /** 站点上限：登录字段优先，否则按套餐名读本机兜底表。 */
  siteCap(): number | null {
    const user = session
    if (user && user.siteLimit !== undefined) return user.siteLimit
    return siteCapForPlan(user?.plan || '专业版')
  },
  planName(): string {
    return session?.plan || '专业版'
  }
}
