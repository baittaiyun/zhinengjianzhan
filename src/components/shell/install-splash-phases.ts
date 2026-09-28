export type SplashPhase = {
  until: number
  label: string
}

export const INSTALL_SPLASH_PHASES: SplashPhase[] = [
  { until: 16, label: '正在检查运行环境…' },
  { until: 38, label: '正在加载 AI 模块…' },
  { until: 58, label: '正在初始化建站引擎…' },
  { until: 78, label: '正在准备界面组件…' },
  { until: 92, label: '正在连接本地服务…' },
  { until: 100, label: '即将进入…' }
]

export const INSTALL_SPLASH_MS = 2600
