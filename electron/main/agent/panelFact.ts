import { VISUAL_STYLES } from '../../../src/components/build/visual-styles'
import type { NeedPanelState } from './buildSession'

const CHANGE = /改成|改为|换成|换一|重新|不要/

function compactOf(text: string): string {
  return text.replace(/\s/g, '')
}

function styleName(panel: NeedPanelState): string {
  return VISUAL_STYLES.find((item) => item.id === panel.styleId)?.name || ''
}

function colorSentence(panel: NeedPanelState, only?: string): string {
  const colors = panel.colors || []
  if (only) {
    const hit = colors.find((item) => item.label === only)
    return hit ? `${only}是 ${hit.color}。` : `${only}还没定。`
  }
  const name = styleName(panel)
  const bits = colors.map((item) => `${item.label} ${item.color}`).join('，')
  if (name && bits) return `现在是${name}。${bits}。`
  if (bits) return `颜色是${bits}。视觉方向还没选定。`
  if (name) return `视觉方向是${name}。三颗颜色还没定。`
  return '视觉风格和颜色都还没定。'
}

export function panelFactAnswer(text: string, panel: NeedPanelState): string | null {
  const compact = compactOf(text)
  if (!compact || CHANGE.test(compact)) return null

  const asksAllColors = /(现在|目前).{0,12}(颜色|视觉|风格|配色)|(视觉风格|配色|颜色).{0,8}(是什么|是啥|哪些|什么样)/.test(compact)
  const oneLabel = (['主色', '辅助色', '点缀色'] as const).filter((label) => compact.includes(label))
  const asksOne = oneLabel.length === 1 && /是什么|是啥|是哪|现在|目前/.test(compact) && !asksAllColors
  // 只认疑问句。「我们品牌是柏态云」是在告诉你，不是在问，不能截下来不给模型
  const asking = /[?？]|是什么|是啥|叫什么|有哪些|哪几个|什么样|记成了|记的是|写的是/.test(compact)
  if (!asking) return null
  const asksBrand = /(品牌|公司)(名|名字|名称)?.{0,6}(是什么|叫什么|是啥|记成了|记的是|写的是)|现在的品牌/.test(compact)
  const asksIndustry = /行业.{0,6}(是什么|是啥|记成了|记的是|写的是)|现在的行业/.test(compact)
  const asksColumns = /栏目有哪些|有哪些栏目|现在有哪些页|栏目.{0,4}(是什么|是哪些|哪几个)/.test(compact)

  const parts: string[] = []
  if (asksAllColors) parts.push(colorSentence(panel))
  else if (asksOne) parts.push(colorSentence(panel, oneLabel[0]))
  if (asksBrand) parts.push(panel.brand.trim() ? `品牌是${panel.brand.trim()}。` : '品牌还没写。')
  if (asksIndustry) parts.push(panel.industry.trim() ? `行业是${panel.industry.trim()}。` : '行业还没写。')
  if (asksColumns) {
    const names = (panel.columns || []).map((item) => item.name.trim()).filter(Boolean)
    parts.push(names.length ? `栏目是${names.join('、')}。` : '栏目还没定。')
  }
  return parts.length ? parts.join('') : null
}

export function spokenKeepsFacts(facts: string, spoken: string): boolean {
  if (!spoken.trim()) return false
  const hexes = facts.match(/#[0-9A-Fa-f]{6}/gi) || []
  if (hexes.some((hex) => !spoken.toUpperCase().includes(hex.toUpperCase()))) return false
  const compactSpoken = spoken.replace(/\s/g, '')
  const compactFacts = facts.replace(/\s/g, '')
  for (const style of VISUAL_STYLES) {
    const full = style.name.replace(/\s/g, '')
    const head = style.name.split('·')[0].replace(/\s/g, '')
    if (compactFacts.includes(full) && !compactSpoken.includes(head)) return false
  }
  if (!facts.includes('大红') && spoken.includes('大红')) return false
  const named = facts.match(/(?<=(?:品牌|行业)是)[^。]+/)
  if (named && !compactSpoken.includes(named[0].replace(/\s/g, ''))) return false
  const columns = facts.match(/(?<=栏目是)[^。]+/)
  if (columns) {
    const items = columns[0].split('、').map((item) => item.trim()).filter(Boolean)
    if (items.some((item) => !spoken.includes(item))) return false
  }
  return true
}

const STYLE_NAMES = ['干净专业·蓝', '科技深色', '商务简约·灰白', '活力现代·绿橙']

export function intakeConfirmFacts(text: string): string | null {
  const compact = text.replace(/\s/g, '')
  const bits: string[] = []
  const brand = text.match(/(?:公司|品牌)(?:叫|是|名称是)\s*([^，,。]{1,20})/)
  if (brand) bits.push(`品牌：${brand[1].trim()}`)
  const industry = text.match(/([^，,。]{2,16})行业/)
  if (industry) bits.push(`行业：${industry[1].trim()}`)
  if (/企业和个人|个人和企业|企业和个人都|都看/.test(compact)) bits.push('目标客户：企业和个人')
  else if (/只给企业|面向企业|企业客户/.test(compact)) bits.push('目标客户：企业')
  else if (/个人用户|只给个人|面向个人/.test(compact)) bits.push('目标客户：个人')
  const columns = text.match(/栏目(?:要|是|有|包括)\s*([^。]+)/)
  if (columns) bits.push(`栏目：${columns[1].replace(/[，,、\s]+$/g, '').trim()}`)
  const style = STYLE_NAMES.find((name) => compact.includes(name.replace(/\s/g, '')))
  if (style) bits.push(`视觉方向：${style}`)
  if (bits.length < 3) return null
  return `${bits.join('。')}。`
}

export function confirmReplyOk(facts: string, spoken: string): boolean {
  if (!spoken.trim()) return false
  if (!/对不对|合适吗|看对吗|是不是这样|有没有要改/.test(spoken)) return false
  if (/获客|接订单|现成材料|电话多少|第一套是|Hero|Banner/.test(spoken)) return false
  const columns = facts.match(/(?<=栏目：)[^。]+/)
  const names = columns ? columns[0].split(/[、，,]/).map((item) => item.trim()).filter(Boolean) : []
  if (names.some((name) => !spoken.includes(name))) return false
  const brand = facts.match(/(?<=品牌：)[^。]+/)
  if (brand && !spoken.includes(brand[0].trim())) return false
  const style = facts.match(/(?<=视觉方向：)[^。]+/)
  if (style && !spoken.replace(/\s/g, '').includes(style[0].replace(/\s/g, ''))) return false
  return true
}
