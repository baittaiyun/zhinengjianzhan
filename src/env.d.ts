/// <reference types="vite/client" />

import type { ElectronAPI } from '../electron/preload/api'

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, unknown>
  export default component
}

export {}
