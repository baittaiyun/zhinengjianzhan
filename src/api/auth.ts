import type { ProfileUpdate, StubUser } from '../../electron/preload/api'

export async function login(phone: string): Promise<StubUser> {
  const res = await window.electronAPI.auth.login(phone)
  return res.data
}

export async function logout(): Promise<void> {
  await window.electronAPI.auth.logout()
}

export async function session(): Promise<StubUser | null> {
  const res = await window.electronAPI.auth.session()
  return res.data
}

export async function updateProfile(payload: ProfileUpdate): Promise<StubUser | null> {
  const res = await window.electronAPI.auth.updateProfile(payload)
  return res.data
}
