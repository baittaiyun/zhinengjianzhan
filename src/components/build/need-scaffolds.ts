export type CmsScaffoldId = 'fastadmin' | 'xunrui' | 'empire' | 'wordpress'
export type CssScaffoldId = 'bootstrap' | 'bulma' | 'tailwind'
export type LocalEnvId = 'phpstudy' | 'bt-win' | 'flyenv'
export type AnalyticsId = 'none' | 'cloudflare' | 'umami' | 'baidu' | 'ga4'
/** 原型即上线：交互统一用原生 JS，不向用户暴露选项 */
export type JsScaffoldId = 'vanilla'
export const DEFAULT_JS_FRAMEWORK: JsScaffoldId = 'vanilla'

export type CmsScaffold = {
  id: CmsScaffoldId
  name: string
  desc: string
  enabled: boolean
}

export type CssScaffold = {
  id: CssScaffoldId
  name: string
  desc: string
  cls: string
}

export type LocalEnvOption = {
  id: LocalEnvId
  name: string
  desc: string
}

/** 本地预览 / 开发栈，与「本地环境」页一致 */
export const LOCAL_ENV_OPTIONS: LocalEnvOption[] = [
  { id: 'phpstudy', name: '小皮面板', desc: 'Windows · PHP + MySQL + Nginx' },
  { id: 'bt-win', name: '宝塔 Windows', desc: '与线上一键部署协同' },
  { id: 'flyenv', name: 'FlyEnv', desc: 'Win / macOS / Linux 跨平台' }
]

export const CMS_SCAFFOLDS: CmsScaffold[] = [
  { id: 'fastadmin', name: 'FastAdmin', desc: 'ThinkPHP · 后台 CRUD · v1 默认', enabled: true },
  { id: 'xunrui', name: '迅睿 CMS', desc: '规划中', enabled: false },
  { id: 'empire', name: '帝国 CMS', desc: '规划中', enabled: false },
  { id: 'wordpress', name: 'WordPress', desc: '规划中', enabled: false }
]

export const CSS_SCAFFOLDS: CssScaffold[] = [
  { id: 'bootstrap', name: 'Bootstrap', desc: '组件丰富 · 企业站常用', cls: 'c-bootstrap' },
  { id: 'bulma', name: 'Bulma', desc: '轻量现代 · Flex 布局', cls: 'c-bulma' },
  { id: 'tailwind', name: 'Tailwind', desc: '原子类 · 定制灵活', cls: 'c-tailwind' }
]

export type AnalyticsOption = {
  id: AnalyticsId
  name: string
  desc: string
  cls: string
  /** 占位提示：统计 ID / token */
  idPlaceholder?: string
}

/** 均为免费方案；开发阶段写入 brief，上线前在对应平台取 ID */
export const ANALYTICS_OPTIONS: AnalyticsOption[] = [
  { id: 'none', name: '暂不接入', desc: '上线后再补统计代码', cls: 'a-none' },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    desc: '免费 · 隐私友好 · 无 Cookie',
    cls: 'a-cf',
    idPlaceholder: 'Cloudflare 站点 token（beacon.min.js 参数）'
  },
  {
    id: 'umami',
    name: 'Umami',
    desc: '开源免费 · 可自托管',
    cls: 'a-umami',
    idPlaceholder: 'Umami Website ID（UUID）'
  },
  {
    id: 'baidu',
    name: '百度统计',
    desc: '国内常用 · 免费',
    cls: 'a-baidu',
    idPlaceholder: '百度统计 hm.js? 后的站点 ID'
  },
  {
    id: 'ga4',
    name: 'Google Analytics',
    desc: '免费 · GA4 测量 ID',
    cls: 'a-ga',
    idPlaceholder: 'G-XXXXXXXXXX'
  }
]

export type OptimizationOption = {
  id: string
  label: string
  desc: string
  /** 对应 resources/agents/global/skills/ 内章节 id */
  skillGroup: 'seo' | 'geo'
}

/** Agent 预设技能（主进程 readAgentSkill 读取） */
export const OPTIMIZATION_SKILL_FILES = {
  seo: 'global/skills/seo-optimization.md',
  geo: 'global/skills/geo-optimization.md'
} as const

export const SEO_OPTIONS: OptimizationOption[] = [
  { id: 'meta', label: '页面 Meta', desc: '每页 title / description / keywords', skillGroup: 'seo' },
  { id: 'sitemap', label: '站点地图', desc: 'sitemap.xml + robots.txt', skillGroup: 'seo' },
  { id: 'schema', label: '结构化数据', desc: 'Organization / WebSite / Breadcrumb', skillGroup: 'seo' },
  { id: 'og', label: '分享预览', desc: 'Open Graph 与社交卡片', skillGroup: 'seo' }
]

export const GEO_OPTIONS: OptimizationOption[] = [
  {
    id: 'entity',
    label: '品牌实体',
    desc: '公司名、定位、服务清晰，便于 AI 识别',
    skillGroup: 'geo'
  },
  {
    id: 'faq',
    label: 'FAQ 区块',
    desc: '问答结构化，便于 AI 搜索引用',
    skillGroup: 'geo'
  },
  {
    id: 'semantic',
    label: '语义化结构',
    desc: '标题层级、列表与段落利于 AI 理解',
    skillGroup: 'geo'
  },
  {
    id: 'content',
    label: '可检索内容',
    desc: '新闻/案例正文完整，少图片替文案',
    skillGroup: 'geo'
  }
]

export function defaultSeoChecks(): Record<string, boolean> {
  return Object.fromEntries(SEO_OPTIONS.map((o) => [o.id, true]))
}

export function defaultGeoChecks(): Record<string, boolean> {
  return Object.fromEntries(GEO_OPTIONS.map((o) => [o.id, o.id === 'entity' || o.id === 'semantic']))
}
