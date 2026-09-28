export type ProtoTabId = '首页' | '关于我们' | '产品服务' | '新闻动态' | '联系我们'

export const PROTO_TABS: ProtoTabId[] = ['首页', '关于我们', '产品服务', '新闻动态', '联系我们']

export const PROTO_PRODUCTS = [
  { title: '弹性云主机', desc: '按需扩容，分钟级交付，支持多可用区部署。', tag: '核心' },
  { title: '智能建站', desc: 'AI 生成页面与内容，一键发布到宝塔环境。', tag: '热门' },
  { title: '对象存储', desc: '海量静态资源托管，CDN 加速，按量计费。', tag: '' },
  { title: '企业安全', desc: 'WAF、DDoS 防护与等保合规咨询一体化。', tag: '' }
]

export const PROTO_NEWS = [
  { date: '2026-03-18', title: '柏态云发布新一代 AI 建站引擎', excerpt: '支持需求对话、原型预览到代码生成全流程。' },
  { date: '2026-03-02', title: '西南区域机房扩容完成', excerpt: '时延降低 18%，为本地企业提供更低延迟访问。' },
  { date: '2026-02-14', title: '与多家财税 SaaS 达成生态合作', excerpt: '打通企业官网与业务系统，实现统一品牌输出。' }
]
