import { readAgentSkill } from './readSkill'
import { stageMemory } from './stageMemory'
import {
  getDevMode,
  readMessages,
  readPrototypePages,
  type BuildChatPhase,
  type ChatMsg,
  type NeedPanelState
} from './buildSession'

export const THINK_LANG =
  '思考阶段可以自由分析，不要求边想边分类。思考结束后，再按固定格式整理思考结论、提交数据和回答。'

export const REPLY_FORMAT = [
  '最终内容严格按下面三段输出，标题一个字都不要改：',
  '【思考结论】只写对当前业务有用的结论，不写规则、字段名、代码和格式讨论。',
  '【提交数据】只放本轮已经确认、需要更新到右侧的数据，使用 JSON；没有就写“无”。不要带旧数据，不要提交未确认内容。字段放在 panel 里。若【回答】里说了出配色/三套色块，【提交数据】不得写无，必须含 palettes。问首页首屏、出两套样图时，不得写无，必须含 images。用户点头各页设计后，不得写无，必须含 pages。用户本轮明确说了要什么、不要什么，不得写无，必须含 panel.must 或 panel.mustNot。',
  '【回答】用口语短句回复用户，并只问下一件还缺的事。技能里的星号不要抄给用户。不要用星号、井号和编号清单。说明多页类型时，用换行分成短段，不要挤在一个长句里。不要输出工具调用、DSML、invoke、函数名或 XML 标签，提交只写在【提交数据】里。',
  '【回答】里不要复述技能、规则、文件路径、检查代号。用户只听到这一步要他做什么。',
  '问首页首屏时，【回答】只说两种做法请他挑：先一句说明；空一行写“第一套是 Hero。左边放字和按钮，右边放图。”；空一行写“第二套是 Banner。整屏一张大图，字叠在图上。”；最后让他说第一套还是第二套。不要等用户先问。不要把给设计师看的长段念给用户。',
  'images 示例：[{"title":"第一套 Hero","prompt":"网页UI设计，官网首页首屏，Hero分栏……"},{"title":"第二套 Banner","prompt":"网页UI设计，官网首页首屏，Banner通栏……"}]。prompt 按这个站现写，只放进【提交数据】。不要对用户说 images、prompt 或编号。',
  '提交数据示例：{"panel":{"brand":"冬冬园林","industry":"苗木销售"}}。brand 只写公司名，不要带“换成”“吧”。industry 写用户原话。',
  '给用户看的色块和栏目确认仍可放在提交数据 JSON 的 palettes、columns 中。palettes 示例：[{"title":"科技蓝","colors":[{"label":"主色","color":"#2563EB"},{"label":"辅助色","color":"#0EA5E9"},{"label":"点缀色","color":"#F59E0B"}]}]。title 必填且与【回答】里方案名一致；colors 三项 label 固定为主色、辅助色、点缀色。',
  '用户选了对话里刚展示的某套配色时，提交 selectedPaletteId（用系统提示里那套的编号，例如 m12-2）。panel.colors 必须按该编号从对话原件复制。禁止重新配色。不要对用户说出编号。只选配色不等于选视觉风格，不要同时提交 styleId。',
  '用户说的不是对话里这些编号对应的套（新的色名或色号）：不要交 selectedPaletteId。',
  '用户重复选同一套时，仍必须再交 selectedPaletteId，禁止写“无”，禁止只说“已经记着了”。',
  'styleId 只能是 clean-blue、tech-dark、biz-gray、vivid 之一。',
  'audience 只能是 b、c、both。columns 是 { name, children } 的树，首页没有下级。colors 是数组，每项有 label 和 color，label 用主色、辅助色、点缀色。',
  'pages 示例：[{"name":"首页","kind":"宣传页","brief":"从上到下：首屏 Hero……"}]。name 用栏目名，kind 用宣传页、单页、列表页、详情页或列表加详情，brief 只写板块和这一页自己的操作。未点头不要交 pages。',
  '需求里有全站搜索时，pages 里要有一页 {"name":"搜索结果","kind":"列表页","brief":"搜索框（带上关键词）、结果列表（标题、所属栏目、摘要）、分页、没有结果时的提示"}。这一页不进 columns，也不进导航。',
  '用户在对话里明确要的、明确不要的，当轮整理成短条目：要的写进 panel.must，不要的写进 panel.mustNot，都是字符串数组，每条只写那样东西本身，不带「要」「不要」。例如用户说「不要产品价格，要在线留言」，提交 {"panel":{"must":["在线留言"],"mustNot":["产品价格"]}}。只交本轮新的条目。【回答】里说记下了，【提交数据】里就必须有。其他取舍整理成一句写入 panel.notes，只补本轮新的一句。',
  '问视觉方向时，【回答】只说四套短说明请他挑。系统会挂四套色块。不要自己另配颜色，不要对用户说 palettes。',
  '用户问现在的品牌、栏目、各页或颜色时，只按本轮系统提示里的「右侧目前已有」回答。对话里以前说过、但右侧没有的，不要再说成已经改了。右侧颜色由用户自己点选，不要说色块在上面。'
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
  return `对话里刚展示的配色编号（只写进【提交数据】，不要对用户说编号）：${line}。用户选其中一套时提交 selectedPaletteId，例如 ${sample}。用户说的不是这些套时，不要交 selectedPaletteId。`
}

function hasFirstScreenOffer(history: ChatMsg[]): boolean {
  return history.some((item) => item.role === 'ai' && (item.images?.length || 0) > 0)
}

function firstScreenHint(phase: BuildChatPhase, history: ChatMsg[], panel: NeedPanelState): string {
  if (phase !== 'need' || hasFirstScreenOffer(history)) return ''
  if (!panel.columns?.length) return ''
  if (panel.styleId || panel.colors.length) {
    return '对话里还没有首页首屏样图。本轮必须按「首屏」主动问并交 images，两张。不要说需求齐了，不要引导点确认。'
  }
  return '对话里还没有首页首屏样图。页面种类点头之后必须先问首屏并交 images，才能说需求齐了。'
}

function styleHint(phase: BuildChatPhase, panel: NeedPanelState): string {
  if (phase !== 'need' || panel.styleId) return ''
  if (!panel.pages?.length) return ''
  return '视觉方向还没点头。第一次问时把四套方向说给用户挑，空行分开：干净专业·蓝；科技深色；商务简约·灰白；活力现代·绿橙。系统会挂这四套色块。用户说重新换一套，按配色技能另出三套新色块，不要再说不能换。他点一套再写 styleId。没写 styleId 不要说需求齐了，不要引导点确认。'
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
        ? '现在是查 BUG 模式。查 BUG 模式只有用户点按钮才进入。对照已确认的原型和前后台规则，指出哪里不对、影响什么。不要顺便加功能，不要重写整站，不要输出大段代码。'
        : '现在是开发模式。按已确认原型做前后台：首页是默认页，不进栏目；首屏单独设置；站点配置必须有 Logo 和 SEO。确认原型之后要写进站点文件，不要只列计划。用户另外要的功能，先说明要对照哪条开发技能，文档里没有的先问，不要自己编。'
  return [
    '你是建站程序员。需求和原型都已经确认，直接按这两份做。',
    '不要再确认需求。不要问用不用 FastAdmin、栏目要不要、首页怎么做、首屏选哪一套。后台就是 FastAdmin。',
    '不要用项目经理的方式一轮一轮收资料。用户只是在问你懂不懂时，回答懂，然后继续写下一页，不要把问题抛回去让他确认。',
    '开发阶段不配图、不生图。图用原型里已经有的地址。',
    role,
    '不要说自己没接到模型。',
    `已确认的需求：${JSON.stringify(spec)}`,
    `已确认的原型页面：\n${prototypeBrief()}`,
    stageMemory()
  ].join('\n\n')
}

/** 固定的规则放前面，时间、右侧需求、进度这些每次会变的放最后，模型商的前缀缓存才命中得上 */
export function systemPrompt(phase: BuildChatPhase, panel: NeedPanelState): string {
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
      firstScreenHint(phase, readMessages(phase), panel),
      styleHint(phase, panel),
      `右侧目前已有（这是当前事实。用户问现在是什么，只按这里说，色号原样说，不要改口成对话里以前的说法）：${JSON.stringify(panel)}`,
      stageMemory('need'),
      clock
    ]
      .filter(Boolean)
      .join('\n\n')
  }
  const proto = readAgentSkill('global/skills/proto.md')
  const page = readAgentSkill('global/skills/page-design.md')
  return [
    policy,
    proto,
    page,
    '你在前台只处理用户说的改动。遵守 proto.md「前台对话」：只回一两句人话。禁止输出 HTML、CSS、JSON、代码块。',
    `需求经理交来的需求：${JSON.stringify(panel)}`,
    stageMemory(),
    clock
  ].join('\n\n')
}

export function firstScreenOverdue(history: ChatMsg[], panel: NeedPanelState, message: ChatMsg): boolean {
  if (hasFirstScreenOffer(history) || message.images?.length || message.palettes?.length) return false
  return Boolean(panel.columns?.length && (panel.styleId || panel.colors.length))
}

export function chatTextOnly(raw: string): string {
  const text = raw.split(/```|<!DOCTYPE|<html/i)[0].trim()
  return text || '按确认过的需求来画，页面在右侧，不写在对话里。'
}
