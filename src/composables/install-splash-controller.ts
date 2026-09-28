import { ref } from 'vue'

const topWindow = typeof window === 'undefined' || window.self === window.top

export const installSplashOpen = ref(topWindow)
export const installSplashPlayId = ref(0)

export function previewInstallSplash(): void {
  if (!topWindow) return
  installSplashPlayId.value += 1
  installSplashOpen.value = true
}

export function closeInstallSplash(): void {
  installSplashOpen.value = false
}
