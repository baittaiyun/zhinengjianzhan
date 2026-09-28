import { contextBridge, ipcRenderer } from 'electron'
import type { BuildPhase, ChatMsg, CompareKind, ElectronAPI, LocalEnvInstallProgress, ModelSlotId, NeedPanelState, ProtoWork } from './api'

const electronAPI: ElectronAPI = {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
    close: () => ipcRenderer.invoke('window:close')
  },
  shell: {
    openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', { url })
  },
  auth: {
    login: (phone) => ipcRenderer.invoke('jz:auth:login', { phone }),
    logout: () => ipcRenderer.invoke('jz:auth:logout'),
    session: () => ipcRenderer.invoke('jz:auth:session'),
    updateProfile: (payload) => ipcRenderer.invoke('jz:auth:updateProfile', payload)
  },
  sites: {
    list: () => ipcRenderer.invoke('jz:sites:list'),
    get: (id: string) => ipcRenderer.invoke('jz:sites:get', { id }),
    current: () => ipcRenderer.invoke('jz:sites:current'),
    create: () => ipcRenderer.invoke('jz:sites:create'),
    quota: () => ipcRenderer.invoke('jz:sites:quota'),
    open: (id: string) => ipcRenderer.invoke('jz:sites:open', { id }),
    openCurrent: () => ipcRenderer.invoke('jz:sites:openCurrent'),
    touch: (payload?: { id?: string; name?: string }) => ipcRenderer.invoke('jz:sites:touch', payload || {}),
    remove: (id: string) => ipcRenderer.invoke('jz:sites:remove', { id })
  },
  versions: {
    list: (siteId: string) => ipcRenderer.invoke('jz:versions:list', { siteId }),
    diff: (siteId: string, versionId: string, compare: CompareKind) =>
      ipcRenderer.invoke('jz:versions:diff', { siteId, versionId, compare }),
    rollback: (siteId: string, versionId: string) =>
      ipcRenderer.invoke('jz:versions:rollback', { siteId, versionId })
  },
  build: {
    getPhase: () => ipcRenderer.invoke('jz:build:getPhase'),
    setPhase: (phase: BuildPhase) => ipcRenderer.invoke('jz:build:setPhase', { phase }),
    messages: (phase) => ipcRenderer.invoke('jz:build:messages', { phase }),
    panel: () => ipcRenderer.invoke('jz:build:panel'),
    savePanel: (panel: NeedPanelState) => ipcRenderer.invoke('jz:build:savePanel', { panel }),
    chat: (payload) => ipcRenderer.invoke('jz:build:chat', payload),
    startProto: () => ipcRenderer.invoke('jz:build:startProto'),
    repairProto: () => ipcRenderer.invoke('jz:build:repairProto'),
    prototypeHtml: () => ipcRenderer.invoke('jz:build:prototypeHtml'),
    prototypePages: () => ipcRenderer.invoke('jz:build:prototypePages'),
    savePrototypePage: (payload: { name: string; html: string; changeLine?: string }) =>
      ipcRenderer.invoke('jz:build:savePrototypePage', payload),
    appendNeedChange: (payload: { kind: 'proto' | 'dev'; line: string }) =>
      ipcRenderer.invoke('jz:build:appendNeedChange', payload),
    onProtoWork: (handler: (work: ProtoWork) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, work: ProtoWork) => handler(work)
      ipcRenderer.on('jz:build:protoWork', listener)
      return () => ipcRenderer.removeListener('jz:build:protoWork', listener)
    },
    onChatPush: (handler: (payload: { phase: 'need' | 'proto'; message: ChatMsg }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, payload: { phase: 'need' | 'proto'; message: ChatMsg }) =>
        handler(payload)
      ipcRenderer.on('jz:build:chatPush', listener)
      return () => ipcRenderer.removeListener('jz:build:chatPush', listener)
    },
    updatePalette: (payload) => ipcRenderer.invoke('jz:build:updatePalette', payload),
    updateSelectedSwatch: (payload) => ipcRenderer.invoke('jz:build:updateSelectedSwatch', payload)
  },
  model: {
    list: () => ipcRenderer.invoke('jz:model:list'),
    save: (payload) => ipcRenderer.invoke('jz:model:save', payload),
    ping: (id: ModelSlotId) => ipcRenderer.invoke('jz:model:ping', { id })
  },
  workspace: {
    getPath: () => ipcRenderer.invoke('jz:workspace:getPath'),
    read: (path: string) => ipcRenderer.invoke('jz:workspace:read', { path }),
    write: (payload: { path: string; content: string }) =>
      ipcRenderer.invoke('jz:workspace:write', payload)
  },
  tour: {
    get: () => ipcRenderer.invoke('jz:tour:get'),
    complete: () => ipcRenderer.invoke('jz:tour:complete'),
    reset: () => ipcRenderer.invoke('jz:tour:reset')
  },
  localenv: {
    detect: (payload) => ipcRenderer.invoke('jz:localenv:detect', payload),
    select: (payload) => ipcRenderer.invoke('jz:localenv:select', payload),
    openInstall: (payload) => ipcRenderer.invoke('jz:localenv:openInstall', payload),
    listDrives: () => ipcRenderer.invoke('jz:localenv:listDrives'),
    install: (payload) => ipcRenderer.invoke('jz:localenv:install', payload),
    openPath: (payload) => ipcRenderer.invoke('jz:localenv:openPath', payload),
    openPanel: (payload) => ipcRenderer.invoke('jz:localenv:openPanel', payload),
    onInstallProgress: (handler: (progress: LocalEnvInstallProgress) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, progress: LocalEnvInstallProgress) => handler(progress)
      ipcRenderer.on('jz:localenv:installProgress', listener)
      return () => ipcRenderer.removeListener('jz:localenv:installProgress', listener)
    }
  },
  server: {
    list: () => ipcRenderer.invoke('jz:server:list'),
    save: (payload) => ipcRenderer.invoke('jz:server:save', payload),
    remove: (payload) => ipcRenderer.invoke('jz:server:remove', payload),
    test: (payload) => ipcRenderer.invoke('jz:server:test', payload),
    localAddress: () => ipcRenderer.invoke('jz:server:localAddress')
  },
  preview: {
    config: () => ipcRenderer.invoke('jz:preview:config'),
    saveConfig: (payload) => ipcRenderer.invoke('jz:preview:saveConfig', payload),
    test: () => ipcRenderer.invoke('jz:preview:test'),
    publish: (payload) => ipcRenderer.invoke('jz:preview:publish', payload),
    deleteProject: () => ipcRenderer.invoke('jz:preview:deleteProject'),
    clearConfig: () => ipcRenderer.invoke('jz:preview:clearConfig')
  }
}

contextBridge.exposeInMainWorld('electronAPI', electronAPI)
