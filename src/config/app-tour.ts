export type TourPlacement = 'right' | 'bottom' | 'top' | 'left'

export type TourStepDef = {
  /** 高亮区域 */
  target: string
  /** 气泡箭头锚点；默认同 target */
  anchor?: string
  route: string
  title: string
  body: string
  placement: TourPlacement
  /** 锚点与气泡间距，默认 14 */
  gap?: number
  /** 气泡额外垂直偏移，正数往下 */
  offsetY?: number
}

/** 首次打开：逐步跳转并高亮各页关键区域 */
export const APP_TOUR_STEPS: TourStepDef[] = [
  {
    route: '/dashboard',
    target: 'dash-create',
    title: '开始 AI 建站',
    body: '在工作台点这里创建新站点，AI 会带你走需求 → 原型 → 开发 → 上线。',
    placement: 'bottom'
  },
  {
    route: '/build',
    target: 'build-flow',
    title: 'AI 建站 · 四阶段',
    body: '左侧和 AI 对话，右侧随阶段切换。需求确认 → 原型预览 → 代码开发 → 选择服务器上线。',
    placement: 'bottom',
    gap: 22,
    offsetY: 14
  },
  {
    route: '/sites',
    target: 'sites-main',
    anchor: 'sites-filter',
    title: '我的站点',
    body: '所有本地与线上站点在这里管理，可筛选、搜索，并继续未完成的项目。',
    placement: 'bottom',
    gap: 6,
    offsetY: -10
  },
  {
    route: '/models',
    target: 'models-panel',
    anchor: 'models-panel',
    title: '模型配置',
    body: 'Token 需自行在模型商购买（BYOK），在此填写 API Key 后 AI 才能工作。',
    placement: 'bottom',
    gap: 18
  },
  {
    route: '/preview',
    target: 'preview-panel',
    title: '客户预览',
    body: '在这里填写 Cloudflare 的 Account ID 和 API Token，右边是创建令牌的步骤。配好之后，可以把原型发成一条链接给客户看。',
    placement: 'top',
    gap: 16
  },
  {
    route: '/dashboard',
    target: 'nav-dash',
    title: 'AI 工作台',
    body: '随时回到这里查看站点数量、模型消耗和进行中的任务。引导结束，开始使用吧。',
    placement: 'right'
  }
]
