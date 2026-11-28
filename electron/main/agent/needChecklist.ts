import type { ChatMsg, HeroStyle, NeedPanelState, NeedPending } from './buildSession'
import { columnNamesOf } from './buildSession'

/**
 * 需求清单：程序记"哪些已定、哪件还缺"，每轮只把"下一件要问的"交给模型。
 * 顺序只是优先级，不是闸门：用户任何一句话里带的信息都当轮落格，不等轮到那一步。
 */
export type NeedSlot =
  | 'brand'
  | 'industry'
  | 'purpose'
  | 'audience'
  | 'columns'
  | 'pages'
  | 'style'
  | 'firstScreen'
  | 'extras'
  | 'wrapup'

export const SLOT_LABEL: Record<NeedSlot, string> = {
  brand: '品牌或公司名',
  industry: '业务和行业',
  purpose: '网站用来干什么',
  audience: '给谁看',
  columns: '栏目',
  pages: '各页怎么排',
  style: '视觉方向和颜色',
  firstScreen: '首页首屏形式',
  extras: '材料与联系方式',
  wrapup: '收尾'
}

export function realColumns(panel: NeedPanelState): string[] {
  return columnNamesOf(panel.columns).filter((name) => name !== '首页')
}

export function hasFirstScreenImages(history: ChatMsg[]): boolean {
  return history.some((item) => item.role === 'ai' && (item.images?.length || 0) > 0)
}

export function nextSlot(panel: NeedPanelState): NeedSlot {
  const settled = panel.settled || {}
  if (!panel.brand.trim()) return 'brand'
  if (!panel.industry.trim()) return 'industry'
  if (!panel.purpose?.trim()) return 'purpose'
  if (!panel.audience) return 'audience'
  if (!settled.columns || !realColumns(panel).length) return 'columns'
  if (!panel.pages.length) return 'pages'
  if (!panel.styleId) return 'style'
  if (!settled.extrasAsked) return 'extras'
  return 'wrapup'
}

/** 用户一句短话就是在点头 */
export function isAffirmation(text: string): boolean {
  const compact = text.replace(/[\s，。！!、~～]/g, '')
  if (!compact || compact.length > 12) return false
  return /^(确认|可以|可以的|行|行的|好|好的|好啊|对|对的|没问题|就这样|就这么定|同意|OK|ok|嗯|嗯嗯|是的|不用改|不改了|就按这个|按这个来|定了|通过)+$/.test(compact)
}

export function heroChoiceFromText(text: string): HeroStyle {
  const compact = text.replace(/\s/g, '').toLowerCase()
  if (/第一套|第1套|hero|分栏|左字右图|左边放字/.test(compact)) return 'hero'
  if (/第二套|第2套|banner|通栏|整屏大图|大图轮播|轮播/.test(compact)) return 'banner'
  return ''
}

export function userAskedImages(text: string): boolean {
  return /(再|重新|换).{0,3}(出|来|生|画).{0,3}(样图|首屏图|图)|样图.{0,4}(再|重新)/.test(text.replace(/\s/g, ''))
}

function settledLines(panel: NeedPanelState): string[] {
  const rows: string[] = []
  if (panel.brand.trim()) rows.push(`品牌：${panel.brand.trim()}`)
  if (panel.industry.trim()) rows.push(`行业：${panel.industry.trim()}`)
  if (panel.purpose?.trim()) rows.push(`用途：${panel.purpose.trim()}`)
  if (panel.audience) rows.push(`受众：${panel.audience === 'b' ? '企业' : panel.audience === 'c' ? '个人' : '企业和个人'}`)
  if (panel.settled?.columns && realColumns(panel).length) rows.push(`栏目（已点头）：${columnNamesOf(panel.columns).join('、')}`)
  if (panel.pages.length) rows.push(`各页种类（已定）：${panel.pages.map((page) => `${page.name}=${page.kind || '未写'}`).join('、')}`)
  if (panel.styleId) rows.push(`视觉方向：${panel.styleId}；颜色：${panel.colors.map((c) => `${c.label}${c.color}`).join('，') || '按方向默认'}`)
  if (panel.heroStyle) rows.push(`首屏：${panel.heroStyle === 'hero' ? 'Hero 分栏' : 'Banner 整屏大图'}`)
  const contact = [
    panel.phone?.trim() ? `电话 ${panel.phone.trim()}` : '',
    panel.address?.trim() ? `地址 ${panel.address.trim()}` : '',
    panel.hours?.trim() ? `工作时间 ${panel.hours.trim()}` : '',
    panel.email?.trim() ? `邮箱 ${panel.email.trim()}` : '',
    panel.icp?.trim() ? `备案号 ${panel.icp.trim()}` : '',
    panel.logo ? 'Logo 已传' : ''
  ].filter(Boolean)
  if (contact.length) rows.push(`联系与资料（已记）：${contact.join('，')}`)
  if (panel.settled?.extrasAsked) rows.push('材料与联系方式：已经问过一轮，用户给的已记，没给的记待补')
  return rows
}

const SLOT_HINT: Record<NeedSlot, string> = {
  brand: '下一件要问：他的公司或品牌叫什么、做什么业务。可以一句话一起问，用户只说了一半也先记一半。',
  industry: '下一件要问：主要做什么业务、属于哪个行业。已知品牌名就带着品牌名问，能从名字看出行业的，直接说你的判断让他点头。',
  purpose: '下一件要问：这个站主要用来干什么（获客留资、展示品牌、还是在线接单）。按行业给出你认为最可能的那种，让他点头或改一句。提交 panel.purpose，写成一句话。',
  audience: '下一件要问：主要给谁看。按业务给判断（比如 SaaS 工具多半给企业看），让他点头。提交 panel.audience：b 企业、c 个人、both 都有。',
  columns: '下一件：定栏目。用户已经说过产品或服务就按那些整理；没说过就按行业出一版常见的；两样都没有就先问产品线。产品或服务超过两个时不要平铺成一级，收进一个一级栏目（卖产品叫「产品中心」，卖服务叫「服务中心」或「解决方案」，按行业选）再把每个产品做它的下级；只有一两个产品可以直接做一级。整理出的栏目放进提交数据 columns:{"title":"栏目","items":["首页","产品中心（SaaS 商城、预约系统、电商）","客户案例","关于我们"]} 给他看（有下级的在括号里列出来），同时交 panel.columns 树（children 里放下级），问合不合适。首页必有且不挂下级；关于我们含联系方式，不另列联系我们。他点头后提交 settled:["columns"]。他改名、增删，就按他说的改一版再交，不要重复确认他已经点过头的。',
  pages: '下一件：各页种类和板块由你定，不要问用户选种类。规则：首页宣传页；一页里有很多条同类内容的（案例、新闻、产品列表）是列表加详情；打开就讲完的是单页。直接交 pages（每页 name、kind、brief，brief 写从上到下有哪些板块），【回答】里用一两句告诉他"各页我这样排，要换哪页说一声"，然后接着问下一件，不要停在这里等点头。',
  style: '下一件：视觉方向。给他四个方向挑：干净专业（蓝）、科技深色、商务简约（灰白）、活力现代（绿橙），用你自己的话各一句说清适合什么样的站，推荐一个并说理由。系统会自动挂四套色块，你不要自己配颜色、不要说 palettes。选了方向就等于定了颜色，后面不要再问主色。用户说了自己的色名或色号，按配色技能出三套让他选。',
  firstScreen: '下一件：首页首屏形式。两种做法：一是 Hero 分栏（左边标题文案和按钮，右边一张图，底色按行业做出层次）；二是 Banner 整屏大图（字不要压在图上，放在图外或不透明的底上，可切换多张）。用你自己的话说清楚各适合什么，推荐一个。两张样图的生图说明放进提交数据 images：[{"title":"第一套 Hero","prompt":"网页UI设计，官网首页首屏，Hero分栏，……"},{"title":"第二套 Banner","prompt":"网页UI设计，官网首页首屏，Banner通栏，……"}]，prompt 按这个站的行业、品牌、已定的视觉方向现写，不要对用户念出来。他选了之后提交 panel.heroStyle：hero 或 banner。',
  extras: '下一件：材料与联系方式，一轮问完、不要拆成多问。一句话列出：公司介绍和各项服务的现成文字（可以直接发 Word/PDF/Markdown）、电话地址工作时间、邮箱、Logo、备案号、旧网站或参考站；微信客服请他在右侧「补充信息 → 微信客服」里操作。有就给、没有就说"都没有"，没有的由 AI 写或先占位。他回答后把给了的记进对应字段，没给的写进 panel.notes 一句"待补：……"，不要再逐项追问。用户报的电话、地址、工作时间、邮箱、备案号、旧网站分别交到 panel.phone/address/hours/email/icp/reference；说不要邮箱之类的写进 mustNot；Logo 请他直接把图片贴进对话或在右侧上传，程序会存，你不要说"收到了"，除非清单里已写着 Logo 已传。',
  wrapup: '必填的都齐了。panel.slogan 还空着就按品牌、业务、用途写一句话定位交上去。【回答】里用两三句把这一单总结给他（品牌、做什么、给谁看、栏目、风格、首屏），请他在右侧核对，没问题就点底部蓝色按钮「确认需求，AI 开始画原型」。不要再问新问题。'
}

export function checklistPrompt(panel: NeedPanelState, slot: NeedSlot): string {
  const done = settledLines(panel)
  const pending = panel.pending
  const lines = [
    '## 需求清单（程序按右侧实际记录算出来的，以这里为准）',
    done.length ? `已定的，不要再问、不要再确认：\n- ${done.join('\n- ')}` : '还什么都没记。',
    pending ? `你上一轮提了一版「${SLOT_LABEL[pending as NeedSlot] || pending}」还在等他点头：他说行就提交 settled:["${pending}"]；他要改就改一版再交。` : '',
    `${SLOT_HINT[slot]}`,
    '用户这一句里不管说到哪几项，全部当轮提交到对应字段，不要因为"还没问到"而不记；记完再问清单里下一件缺的。'
  ]
  return lines.filter(Boolean).join('\n')
}

/** 模型这轮回答为空时，程序按清单接一句，不再只回「记下了。」 */
export function fallbackReply(panel: NeedPanelState, slot: NeedSlot): string {
  const ask: Record<NeedSlot, string> = {
    brand: '先问一下，你们公司或品牌叫什么名字，主要做什么？',
    industry: `${panel.brand.trim() || '你们'}主要做什么业务，属于哪个行业？`,
    purpose: '这个站主要想用来干什么——让客户了解后留联系方式，还是把产品和方案讲清楚做展示，或者直接在线接单？',
    audience: '主要给谁看？企业客户、个人用户，还是两边都有？',
    columns: '栏目这块我先整理一版给你过目，你说说你们主要有哪几类产品或服务。',
    pages: '各页怎么排我这边来定，定好跟你说一声。',
    style: '接下来定一下整体视觉方向，我给你几套挑。',
    firstScreen: '首页打开第一眼这块，我给你两种做法挑一套。',
    extras: '剩下是材料和联系方式：公司介绍和服务内容的现成文字、电话地址工作时间、邮箱、Logo、备案号、旧网站——有就发我，没有就说没有，我先占位。微信客服在右侧「补充信息」里操作。',
    wrapup: '资料到这儿齐了。你在右边核对一遍，没问题就点底部蓝色按钮「确认需求，AI 开始画原型」。'
  }
  return `记下了。${ask[slot]}`
}

/** 确认需求前必须齐的项，缺的返回名字 */
export function missingForConfirm(panel: NeedPanelState): string[] {
  const missing: string[] = []
  if (!panel.brand.trim()) missing.push('品牌或公司名')
  if (!panel.industry.trim()) missing.push('业务和行业')
  if (!realColumns(panel).length) missing.push('栏目')
  if (!panel.pages.length) missing.push('各页怎么排')
  if (!panel.styleId) missing.push('视觉方向')
  return missing
}

/** 这条 AI 消息提了什么等用户点头 */
export function pendingFromMessage(message: ChatMsg, slot: NeedSlot, panel: NeedPanelState): NeedPending {
  if (message.palettes?.length && !panel.styleId) return 'style'
  if (message.columns && !panel.settled?.columns) return 'columns'
  if (slot === 'columns' && !panel.settled?.columns && realColumns(panel).length) return 'columns'
  return ''
}
