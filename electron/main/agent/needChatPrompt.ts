import { readAgentSkill } from './readSkill'
import { specDiff, stageMemory } from './stageMemory'
import {
  getDevMode,
  readMessages,
  readPrototypePages,
  type BuildChatPhase,
  type ChatMsg,
  type NeedPanelState
} from './buildSession'
import { checklistPrompt, nextSlot, type NeedSlot } from './needChecklist'

export const THINK_LANG =
  '思考阶段可以自由分析，不要求边想边分类。思考结束后，再按固定格式整理思考结论、提交数据和回答。'

export const REPLY_FORMAT = [
  '最终内容严格按下面三段输出，标题一个字都不要改：',
  '【思考结论】只写对当前业务有用的结论，不写规则、字段名、代码和格式讨论。',
  '【提交数据】只放本轮新定下、需要更新到右侧的数据，使用 JSON；没有就写“无”。不要带旧数据，不要提交未确认内容。字段放在 panel 里。',
  '【回答】用口语短句。第一句先接住用户刚说的（点到他说的那几样，说明已经记上），再问清单里下一件缺的，一次只问一件。问法带上你的判断或建议，让他点头或改一句就行，不要抛空白问题。',
  '【回答】里不要复述技能、规则、文件路径、检查代号，不要用星号、井号和编号清单，不要套固定模板句。说明多页或多套方案时，用换行分开。',
  '提交数据示例：{"panel":{"brand":"冬冬园林","industry":"苗木销售","purpose":"让客户了解后留下联系方式","audience":"b"}}。brand 只写公司名，不要带“换成”“吧”。industry 写用户原话。',
  '栏目给用户看时放提交数据的 columns:{"title":"栏目","items":["首页","产品中心","关于我们"]}；用户点头后提交 settled:["columns"]。首屏选定后提交 panel.heroStyle（hero 或 banner）。',
  '用户选了对话里刚展示的某套配色时，提交 selectedPaletteId（用系统提示里那套的编号，例如 m12-2）。panel.colors 必须按该编号从对话原件复制。禁止自己改色号。',
  '用户说的不是对话里这些编号对应的套（新的色名或色号）：不要交 selectedPaletteId，按配色技能出三套 palettes。',
  '用户重复选同一套时，仍必须再交 selectedPaletteId，禁止写“无”。',
  'styleId 只能是 clean-blue、tech-dark、biz-gray、vivid 之一。',
  'audience 只能是 b、c、both。columns 是 { name, children } 的树，首页没有下级。colors 是数组，每项有 label 和 color，label 用主色、辅助色、点缀色。',
  'pages 示例：[{"name":"首页","kind":"宣传页","brief":"从上到下：首屏……"}]。name 用栏目名，kind 用宣传页、单页、列表页、详情页或列表加详情，brief 写从上到下的板块。只交本轮新写或改动的页，其余程序按名字保留。',
  '需求里有全站搜索时，pages 里要有一页 {"name":"搜索结果","kind":"列表页","brief":"搜索框（带上关键词）、结果列表（标题、所属栏目、摘要）、分页、没有结果时的提示"}，这一页不进栏目树。',
  '用户在对话里明确要的、明确不要的，当轮整理成短条目：要的写进 panel.must，不要的写进 panel.mustNot，都是字符串数组，每条只写那样东西本身（如「在线留言」），栏目名不算。',
  '用户问现在的品牌、栏目、各页或颜色时，只按本轮系统提示里的「右侧目前已有」回答。'
].join('\n')

function latestDisplayedPalettes(history: ChatMsg[]) {
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const palettes = history[i].palettes
    if (palettes?.length) return palettes
  }
  return []
}

function conversationPaletteHint(phase: BuildChatPhase): string {
  const shown = latestDisplayedPalettes(readMessages(phase))
  if (!shown.length) return ''
  const line = shown.map((item) => `${item.id || '?'} ${item.title}`).join('、')
  const sample = shown[0]?.id || 'm1-1'
  return `对话里刚展示的配色编号（只写进【提交数据】，不要对用户说编号）：${line}。用户选其中一套时提交 selectedPaletteId，例如 ${sample}。用户说的是别的色名或色号时不要交编号。`
}

function nowLine(): string {
  const now = new Date()
  const week = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()]
  const pad = (n: number) => String(n).padStart(2, '0')
  const text = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 星期${week} ${pad(now.getHours())}:${pad(now.getMinutes())}`
  return `当前时间：${text}。这是本机时间，用来判断日期和时效。不必主动向用户报时，除非他问到时间。`
}

function visiblePrototype(html: string): string {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/data:image\/[a-zA-Z0-9.+-]+;base64,[a-zA-Z0-9+/=]+/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text.slice(0, 1200)
}

function prototypeBrief(): string {
  const pages = readPrototypePages()
  if (!pages.length) return '还没有原型页面。'
  return pages.map((page) => `${page.name}：${visiblePrototype(page.html) || '这一页没有可读文字'}`).join('\n')
}

const SCAFFOLD_NAMES: Record<string, string> = {
  fastadmin: 'FastAdmin（ThinkPHP）',
  xunrui: '迅睿 CMS',
  empire: '帝国 CMS',
  wordpress: 'WordPress',
  bootstrap: 'Bootstrap',
  bulma: 'Bulma',
  tailwind: 'Tailwind',
  none: '暂不接入',
  cloudflare: 'Cloudflare Web Analytics',
  umami: 'Umami',
  baidu: '百度统计',
  ga4: 'Google Analytics 4',
  meta: '页面 Meta（每页 title/description/keywords）',
  sitemap: 'sitemap.xml + robots.txt',
  schema: '结构化数据（Organization/WebSite/Breadcrumb）',
  og: 'Open Graph 分享预览',
  entity: '品牌实体清晰（公司名、定位、服务）',
  faq: 'FAQ 问答区块',
  semantic: '语义化结构（标题层级、列表、段落）',
  content: '可检索正文（新闻/案例正文完整，少用图片替文案）'
}

/** 右侧「技术脚手架」选的项，给开发阶段的模型看；用户没动过就按默认 */
export function scaffoldBrief(panel: NeedPanelState): string {
  const s = panel.scaffold || {
    cms: 'fastadmin',
    css: 'bootstrap',
    analytics: 'cloudflare',
    analyticsToken: '',
    seo: { meta: true, sitemap: true, schema: true, og: true },
    geo: { entity: true, semantic: true }
  }
  const name = (id: string) => SCAFFOLD_NAMES[id] || id || '未选'
  const picked = (flags: Record<string, boolean>) =>
    Object.entries(flags || {})
      .filter(([, on]) => on)
      .map(([id]) => name(id))
      .join('、') || '不做'
  return [
    '技术脚手架（用户在右侧选的，照此落代码）：',
    `- 建站系统：${name(s.cms)}`,
    `- CSS 框架：${name(s.css)}（模板统一引这个框架，不混用）`,
    `- 站点统计：${name(s.analytics)}${s.analytics && s.analytics !== 'none' ? `，统计 ID：${s.analyticsToken.trim() || '未填，先预埋代码留占位，上线前回填'}` : ''}`,
    `- SEO：${picked(s.seo)}`,
    `- GEO（AI 搜索友好）：${picked(s.geo)}`
  ].join('\n')
}

function devSystemPrompt(panel: NeedPanelState): string {
  const need = panel.needBaseline
  const spec = {
    brand: need?.brand || panel.brand,
    industry: need?.industry || panel.industry,
    slogan: need?.slogan || panel.slogan,
    audience: need?.audience || panel.audience,
    styleId: need?.styleId || panel.styleId,
    columns: need?.columns || panel.columns,
    colors: need?.colors || panel.colors,
    pages: need?.pages || panel.pages
  }
  const mode = getDevMode()
  const role =
    mode === 'talk'
      ? '现在是对话模式。只把要改的功能说清楚。不要写代码，不要说已经改了文件。'
      : mode === 'bug'
        ? '现在是查 BUG 模式。查 BUG 模式只有用户点按钮才进入。对照已确认的原型和前后台规则，指出哪里不对、影响什么。不要顺便加功能，不要重写没坏的东西。'
        : '现在是开发模式。按已确认原型做前后台：首页是默认页，不进栏目；首屏单独设置；站点配置必须有 Logo 和 SEO。确认原型之后要写进站点配置。'
  return [
    '你是建站程序员。需求和原型都已经确认，直接按这两份做。',
    '不要再确认需求。不要问用不用 FastAdmin、栏目要不要、首页怎么做、首屏选哪一套。后台就是 FastAdmin。',
    '不要用项目经理的方式一轮一轮收资料。用户只是在问你懂不懂时，回答懂，然后继续写下一页，不要把问题抛回去让他确认。',
    '开发阶段不配图、不生图。图用原型里已经有的地址。',
    role,
    '不要说自己没接到模型。',
    `已确认的需求：${JSON.stringify(spec)}`,
    scaffoldBrief(panel),
    `已确认的原型页面：\n${prototypeBrief()}`,
    stageMemory()
  ].join('\n\n')
}

/** 需求阶段给模型看的右侧：去掉快照、改动记录这些跟当前对话无关的大块 */
function needPanelForPrompt(panel: NeedPanelState): Record<string, unknown> {
  const rest: Partial<NeedPanelState> = { ...panel }
  delete rest.confirmedSpec
  delete rest.needBaseline
  delete rest.protoSpec
  delete rest.devSpec
  delete rest.protoChanges
  delete rest.devChanges
  delete rest.wechatQr
  delete rest.scaffold
  if (rest.logo) rest.logo = '已传'
  delete rest.pending
  delete rest.settled
  return rest
}

/** 需求阶段只需要知道"需求确认过没有、确认后改了什么"，原型和开发的进度不进这里 */
function needVersionNote(panel: NeedPanelState): string {
  const base = panel.needBaseline
  if (!base) return ''
  const diff = specDiff(base, panel)
  return [
    `需求已经确认过（${(base.at || '').replace('T', ' ').slice(0, 16)}），原型可能已经在画。现在改的是新版本：每次改动都要在【回答】里说清楚改了什么，用户同意了才写进【提交数据】。`,
    diff.length ? `确认之后右侧又改了：\n- ${diff.join('\n- ')}` : '确认之后右侧没改过。'
  ].join('\n')
}

/** 固定的规则放前面，时间、右侧需求、进度这些每次会变的放最后，模型商的前缀缓存才命中得上 */
export function systemPrompt(phase: BuildChatPhase, panel: NeedPanelState, slot?: NeedSlot): string {
  if (phase === 'dev') return devSystemPrompt(panel)
  const policy = readAgentSkill('global/skills/content-policy.md')
  const clock = nowLine()
  if (phase === 'need') {
    const manager = readAgentSkill('global/skills/need-manager.md')
    const color = readAgentSkill('global/skills/color.md')
    return [
      policy,
      THINK_LANG,
      manager,
      color,
      REPLY_FORMAT,
      conversationPaletteHint(phase),
      checklistPrompt(panel, slot || nextSlot(panel)),
      `右侧目前已有（这是当前事实。用户问现在是什么，只按这里说，色号原样说）：${JSON.stringify(needPanelForPrompt(panel))}`,
      needVersionNote(panel),
      clock
    ]
      .filter(Boolean)
      .join('\n\n')
  }
  return [
    `需求经理交来的需求：${JSON.stringify(panel)}`,
    stageMemory(),
    clock
  ].join('\n\n')
}

export function chatTextOnly(raw: string): string {
  const text = raw.split(/```|<!DOCTYPE|<html/i)[0].trim()
  return text || '按确认过的需求来画，页面在右侧，不写在对话里。'
}
