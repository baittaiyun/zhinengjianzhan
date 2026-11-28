import type { DashboardStats } from '../../src/shared/dashboard-stats'
import type { UpgradeGate, UpgradeProgress, UpgradeSnapshot } from '../../src/shared/upgrade'

export type { UpgradeGate, UpgradeProgress, UpgradeSnapshot }

export type StubUser = {
  name: string
  phone: string
  plan: string
  expire: string
  avatar?: string | null
  siteLimit?: number | null
}

export type SiteQuota = {
  used: number
  limit: number | null
  reached: boolean
  plan: string
}

export type ProfileUpdate = {
  name?: string
  avatar?: string | null
  password?: string
}

export type StubSite = {
  id: string
  name: string
  status: 'online' | 'dev' | 'draft'
  statusLabel: string
  line1: string
  line2: string
  domain: string
  primary: 'enter' | 'continue' | 'visit'
  owned?: boolean
  shot?: string
}

export type BuildPhase = 'need' | 'proto' | 'dev' | 'deploy'
export type DevMode = 'talk' | 'build' | 'bug'

export type ChatSwatch = { label: string; color: string }
export type ChatPalette = { id?: string; title: string; colors: ChatSwatch[] }
export type ChatImage = { title: string; file?: string; src?: string }
export type ChatMsg = {
  id?: string
  role: 'ai' | 'user'
  text: string
  think?: string
  palettes?: ChatPalette[]
  columns?: { title: string; items: string[] }
  images?: ChatImage[]
  paletteSettled?: boolean
  files?: { name: string }[]
  docText?: string
}

export type PanelColumn = { name: string; children?: PanelColumn[] }
export type PanelPage = { name: string; kind: string; brief: string }
export type ConfirmedNeedSpec = {
  at: string
  from: 'need' | 'proto'
  brand: string
  industry: string
  styleId: string
  slogan: string
  audience: '' | 'b' | 'c' | 'both'
  reference: string
  notes: string
  columns: PanelColumn[]
  colors: ChatSwatch[]
  pages: PanelPage[]
}

export type LocalSiteStatus = {
  ready: boolean
  hasSource: boolean
  installed: boolean
  name: string
  host: string
  root: string
  frontUrl: string
  adminUrl: string
  adminUser: string
  adminPass: string
  developed: boolean
  envName: string
  note: string
  files: string[]
}

export type ScaffoldState = {
  cms: string
  css: string
  analytics: string
  analyticsToken: string
  seo: Record<string, boolean>
  geo: Record<string, boolean>
}

export type NeedPanelState = {
  brand: string
  industry: string
  styleId: string
  slogan: string
  audience: '' | 'b' | 'c' | 'both'
  reference: string
  notes: string
  columns: PanelColumn[]
  colors: ChatSwatch[]
  pages: PanelPage[]
  protoChanges: string
  devChanges: string
  confirmedSpec: ConfirmedNeedSpec | null
  needBaseline: ConfirmedNeedSpec | null
  protoSpec: ConfirmedNeedSpec | null
  devSpec: ConfirmedNeedSpec | null
  wechat: string
  wechatQr: string
  wechatMode: '' | 'client' | 'placeholder' | 'none'
  phone?: string
  address?: string
  hours?: string
  email?: string
  icp?: string
  logo?: string
  scaffold?: ScaffoldState | null
  must: string[]
  mustNot: string[]
}

export type ModelSupply = {
  mode: 'byok' | 'platform'
  unit: 'money' | 'token'
  tokenPerYuan: number
  balance: string
  balanceToken: number
  month: string
  packs: { id: number; name: string; price: string; credit: string }[]
  slots: Partial<Record<ModelSlotId, { provider: string; model: string }>>
  choices?: Partial<Record<ModelSlotId, { provider: string; model: string; name: string }[]>>
}

export type ModelSlotId = 'need' | 'design' | 'code' | 'image'
export type ModelSlot = {
  id: ModelSlotId
  provider: string
  model: string
  hasKey: boolean
}

export type CompareKind = 'local-online' | 'snap-online' | 'snap-local'

export type StubVersion = {
  id: string
  siteId: string
  label: string
  at: string
  note: string
  current: boolean
  pathHint: string
}

export type StubDiffRow = {
  file: string
  change: 'changed' | 'added' | 'removed'
  vs: string
}

export type StubDiff = {
  rows: StubDiffRow[]
  aiNote: string
}

export type StubRollback = {
  stub: true
  versionId: string
  message: string
}

export type IpcOk<T> = { ok: true; data: T }
export type IpcFail = { ok: false; code: string; message: string }
export type IpcResult<T> = IpcOk<T> | IpcFail

export type WorkspaceFile = {
  path: string
  content: string
}

export type TourState = {
  completed: boolean
  completedAt: string | null
}

export type LocalEnvUiId = 'phpstudy' | 'bt-win' | 'flyenv'

export type LocalEnvItem = {
  id: LocalEnvUiId
  coreId: 'bt' | 'xp' | null
  name: string
  desc: string
  platform: string
  detail: string
  installed: boolean
  running: boolean
  selected: boolean
  status: 'ready' | 'missing' | 'optional'
  statusLabel: string
  installPath: string | null
  panelUrl: string | null
  installUrl: string | null
}

export type LocalEnvDetectResult = {
  items: LocalEnvItem[]
  selectedId: LocalEnvUiId | null
  scannedAt: string
}

export type LocalEnvDrive = 'C' | 'D' | 'E'

export type LocalEnvDriveInfo = {
  letter: LocalEnvDrive
  root: string
  ready: boolean
  recommended: boolean
  freeBytes: number
  freeLabel: string
}

export type LocalEnvInstallProgress = {
  id: 'bt' | 'xp'
  phase: 'download' | 'extract' | 'launch' | 'done'
  percent: number
  message: string
}

export type LocalAddress = {
  publicIp: string
  lanIp: string
  via: string
}

export type BtServer = {
  id: string
  name: string
  host: string
  status: 'ok' | 'offline'
  statusLabel: string
  checkedAt: string | null
  detail: string
}

export type DeployStepState = 'wait' | 'now' | 'done' | 'warn' | 'fail'
export type DeployStep = { id: string; label: string; detail: string; state: DeployStepState }
export type DeployCheck = { ok: boolean; missing: string[]; notes: string[] }
export type DeployResult = { siteUrl: string; adminUrl: string; first: boolean; warnings: string[] }
export type DeployLast = {
  domain: string
  serverId: string
  siteUrl: string
  adminUrl: string
  adminUser: string
  adminPass: string
  at: string
  steps: DeployStep[]
  warnings: string[]
}

export type CloudflarePreviewConfig = {
  accountId: string
  projectName: string
  hasToken: boolean
  lastUrl: string
  updatedAt: string | null
}

export type ProtoPageWork = { name: string; state: 'wait' | 'writing' | 'shown' | 'stale' }
export type ProtoImageWork = { page: string; done: number; total: number; state: 'wait' | 'drawing' | 'done' }
export type ProtoWork = {
  pages: ProtoPageWork[]
  images: ProtoImageWork[]
  coding: boolean
  step?: string
  page?: { name: string; html: string }
}

export type DevWork = {
  coding: boolean
  file: string
  files: string[]
  note: string
  done?: boolean
}

export type CloudflarePreviewPublishResult = {
  url: string
  deploymentId: string
  projectName: string
  contentVersion: string
}

export type ElectronAPI = {
  window: {
    minimize: () => Promise<IpcOk<boolean>>
    toggleMaximize: () => Promise<IpcOk<boolean>>
    close: () => Promise<IpcOk<boolean>>
    trace: (line: string) => void
  }
  shell: {
    openExternal: (url: string) => Promise<IpcOk<boolean>>
  }
  dashboard: {
    get: () => Promise<IpcOk<DashboardStats>>
  }
  auth: {
    login: (phone: string, password: string) => Promise<IpcResult<StubUser>>
    plans: () => Promise<IpcResult<{ mode: string; kefu_qr?: string; plans: { id: number; name: string; price: string | number; days: number; siteLimit: number | null; intro?: string }[] }>>
    buy: (planId: number) => Promise<IpcResult<{ mode: string; code_url?: string; plan?: { name: string; price: number } }>>
    logout: () => Promise<IpcOk<boolean>>
    session: () => Promise<IpcOk<StubUser | null>>
    refresh: () => Promise<IpcOk<StubUser | null>>
    updateProfile: (payload: ProfileUpdate) => Promise<IpcOk<StubUser | null>>
  }
  sites: {
    list: () => Promise<IpcOk<StubSite[]>>
    get: (id: string) => Promise<IpcOk<StubSite | null>>
    current: () => Promise<IpcOk<StubSite | null>>
    create: () => Promise<IpcResult<StubSite>>
    quota: () => Promise<IpcOk<SiteQuota>>
    open: (id: string) => Promise<IpcResult<StubSite>>
    openCurrent: () => Promise<IpcOk<StubSite | null>>
    touch: (payload?: { id?: string; name?: string }) => Promise<IpcResult<StubSite>>
    remove: (id: string) => Promise<IpcResult<boolean>>
  }
  versions: {
    list: (siteId: string) => Promise<IpcOk<StubVersion[]>>
    diff: (siteId: string, versionId: string, compare: CompareKind) => Promise<IpcOk<StubDiff>>
    rollback: (siteId: string, versionId: string) => Promise<IpcOk<StubRollback>>
  }
  build: {
    getPhase: () => Promise<IpcOk<BuildPhase>>
    setPhase: (phase: BuildPhase) => Promise<IpcOk<BuildPhase>>
    getDevMode: () => Promise<IpcOk<DevMode>>
    setDevMode: (mode: DevMode) => Promise<IpcOk<DevMode>>
    startDev: () => Promise<IpcResult<{ message: ChatMsg; panel: NeedPanelState }>>
    messages: (phase: 'need' | 'proto' | 'dev') => Promise<IpcOk<ChatMsg[]>>
    panel: () => Promise<IpcOk<NeedPanelState>>
    savePanel: (panel: NeedPanelState) => Promise<IpcOk<NeedPanelState>>
    wechatQr: () => Promise<IpcOk<string>>
    saveWechatQr: (data: string, chat?: boolean) => Promise<IpcResult<{ panel: NeedPanelState; src: string; messages?: ChatMsg[] }>>
    logo: () => Promise<IpcOk<string>>
    saveLogo: (data: string, chat?: boolean) => Promise<IpcResult<{ panel: NeedPanelState; src: string; messages?: ChatMsg[] }>>
    chat: (payload: { phase: 'need' | 'proto' | 'dev'; text: string; files?: { name: string; data: string }[] }) => Promise<IpcResult<{ message: ChatMsg; panel: NeedPanelState }>>
    startProto: () => Promise<IpcResult<{ panel: NeedPanelState; html: string }>>
    repairProto: () => Promise<IpcResult<{ panel: NeedPanelState; html: string }>>
    prototypeHtml: () => Promise<IpcOk<string>>
    prototypePages: () => Promise<IpcOk<{ name: string; html: string; file?: string }[]>>
    previewDocument: (html: string) => Promise<IpcOk<string>>
    publishPreview: (html: string) => Promise<IpcOk<string>>
    savePrototypePage: (payload: {
      name: string
      html: string
      changeLine?: string
    }) => Promise<IpcResult<{ pages: { name: string; html: string }[]; panel: NeedPanelState }>>
    appendNeedChange: (payload: {
      kind: 'proto' | 'dev'
      line: string
    }) => Promise<IpcOk<NeedPanelState>>
    onProtoWork: (handler: (work: ProtoWork) => void) => () => void
    onDevWork: (handler: (work: DevWork) => void) => () => void
    onChatPush: (handler: (payload: { phase: 'need' | 'proto'; message: ChatMsg }) => void) => () => void
    updatePalette: (payload: {
      phase: 'need' | 'proto'
      messageId: string
      paletteId: string
      label: string
      color: string
    }) => Promise<IpcOk<NeedPanelState>>
    updateSelectedSwatch: (payload: { label: string; color: string }) => Promise<IpcOk<NeedPanelState>>
    localSiteStatus: () => Promise<IpcResult<LocalSiteStatus>>
    setupLocalSite: () => Promise<IpcResult<LocalSiteStatus>>
    downloadSource: () => Promise<IpcResult<LocalSiteStatus>>
    installSite: () => Promise<IpcResult<LocalSiteStatus>>
  }
  model: {
    list: () => Promise<IpcOk<ModelSlot[]>>
    save: (payload: { id: ModelSlotId; provider: string; model: string; apiKey?: string }) => Promise<IpcResult<ModelSlot>>
    ping: (id: ModelSlotId) => Promise<IpcResult<string>>
    supply: () => Promise<IpcResult<ModelSupply>>
    recharge: (packId: number) => Promise<IpcResult<{ mode?: string; code_url?: string; amount?: string; credit?: string }>>
    /** 余额变了就推一次；blocked 表示刚有一次调用因余额不足被拒 */
    onSupply: (handler: (payload: { supply: ModelSupply; blocked: boolean }) => void) => () => void
  }
  workspace: {
    getPath: () => Promise<IpcResult<{ path: string }>>
    read: (path: string) => Promise<IpcResult<WorkspaceFile>>
    write: (payload: { path: string; content: string }) => Promise<IpcResult<{ path: string }>>
  }
  tour: {
    get: (phone: string) => Promise<IpcOk<TourState>>
    complete: (phone: string) => Promise<IpcOk<TourState>>
    reset: () => Promise<IpcOk<TourState>>
  }
  localenv: {
    detect: (payload?: { force?: boolean }) => Promise<IpcResult<LocalEnvDetectResult>>
    select: (payload: { id: LocalEnvUiId }) => Promise<IpcResult<LocalEnvDetectResult>>
    openInstall: (payload: { id: LocalEnvUiId }) => Promise<IpcResult<boolean>>
    listDrives: () => Promise<IpcResult<{ drives: LocalEnvDriveInfo[] }>>
    install: (payload: { id: LocalEnvUiId; drive: LocalEnvDrive }) => Promise<IpcResult<{ installDir: string; setup: string }>>
    openPath: (payload: { id: LocalEnvUiId }) => Promise<IpcResult<boolean>>
    openPanel: (payload: { id: LocalEnvUiId }) => Promise<IpcResult<boolean>>
    onInstallProgress: (handler: (progress: LocalEnvInstallProgress) => void) => () => void
  }
  server: {
    list: () => Promise<IpcResult<BtServer[]>>
    save: (payload: { id?: string; name?: string; prompt?: string }) => Promise<
      IpcResult<{ server: BtServer; message: string }>
    >
    remove: (payload: { id: string }) => Promise<IpcResult<BtServer[]>>
    test: (payload: { id: string }) => Promise<IpcResult<BtServer>>
    localAddress: () => Promise<IpcResult<LocalAddress>>
  },
  deploy: {
    check: (payload: { serverId: string }) => Promise<IpcResult<DeployCheck>>
    run: (payload: { serverId: string; domain: string }) => Promise<IpcResult<DeployResult>>
    last: () => Promise<IpcResult<DeployLast[]>>
    onProgress: (handler: (steps: DeployStep[]) => void) => () => void
  }
  upgrade: {
    snapshot: (refresh?: boolean) => Promise<IpcResult<UpgradeSnapshot>>
    gate: () => Promise<IpcOk<UpgradeGate>>
    install: (id: number) => Promise<IpcResult<boolean>>
    onProgress: (handler: (progress: UpgradeProgress) => void) => () => void
  },
  preview: {
    config: () => Promise<IpcOk<CloudflarePreviewConfig>>
    saveConfig: (payload: {
      accountId: string
      projectName: string
      apiToken?: string
    }) => Promise<IpcResult<CloudflarePreviewConfig>>
    test: () => Promise<IpcResult<{ message: string }>>
    publish: (payload: { html: string }) => Promise<IpcResult<CloudflarePreviewPublishResult>>
    deleteProject: () => Promise<IpcResult<{ deleted: boolean }>>
    clearConfig: () => Promise<IpcResult<CloudflarePreviewConfig>>
  }
}
