import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { ProfileUpdate, StubUser } from '../../electron/preload/api'
import * as authApi from '@/api/auth'

export const useSessionStore = defineStore('session', () => {
  const user = ref<StubUser | null>(null)
  const ready = ref(false)

  async function refresh(): Promise<void> {
    user.value = await authApi.session()
    ready.value = true
  }

  async function refreshPlan(): Promise<void> {
    if (!user.value) return
    const next = await authApi.refreshPlan()
    if (next && user.value?.phone === next.phone) user.value = next
  }

  async function login(phone: string, password: string): Promise<void> {
    user.value = await authApi.login(phone, password)
  }

  async function logout(): Promise<void> {
    await authApi.logout()
    user.value = null
  }

  async function updateProfile(payload: ProfileUpdate): Promise<void> {
    const next = await authApi.updateProfile(payload)
    if (next) user.value = next
  }

  return { user, ready, refresh, refreshPlan, login, logout, updateProfile }
})
