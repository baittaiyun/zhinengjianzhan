import fs from 'fs'
import path from 'path'

/** 详情页每篇文章自己的内容存在栏目模型字段里；规划文件在站点 runtime/jz-detail-fields.json */
export type DetailField = { name: string; lines?: number; parts?: number; example?: string; ids?: Record<string, number[]> }
export type DetailColumn = { detail: string; fields: DetailField[]; moved?: Record<string, string[]> }
export type DetailFieldPlan = { sep?: string; columns: Record<string, DetailColumn> }

export const DETAIL_FIELDS_FILE = 'runtime/jz-detail-fields.json'
export const VALUE_NL = '\u001f'

export function readDetailFields(root: string): DetailFieldPlan | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(root, DETAIL_FIELDS_FILE), 'utf8')) as DetailFieldPlan
    return raw && raw.columns && typeof raw.columns === 'object' ? raw : null
  } catch {
    return null
  }
}

/** 已挪进文章字段的页面文本：page|block|name */
export function movedPageTexts(plan: DetailFieldPlan | null): Set<string> {
  const out = new Set<string>()
  for (const column of Object.values(plan?.columns || {})) {
    for (const [block, names] of Object.entries(column.moved || {})) for (const name of names) out.add(`${column.detail}|${block}|${name}`)
  }
  return out
}

export function detailColumnOf(plan: DetailFieldPlan | null, view: string): { diy: string; column: DetailColumn } | null {
  const detail = view.replace(/\.html$/i, '').toLowerCase()
  for (const [diy, column] of Object.entries(plan?.columns || {})) if (column.detail.toLowerCase() === detail) return { diy, column }
  return null
}

export function valueLines(value: string): string[] {
  return value
    .split(/\r?\n|\u001f/)
    .map((line) => line.trim())
    .filter(Boolean)
}

export function lineParts(line: string, sep = '｜'): string[] {
  return line.split(sep).map((part) => part.trim())
}

export function idList(value: string): number[] {
  return (value.match(/\d+/g) || []).map(Number)
}

type Facts = {
  columnRows?: { name: string; diyname: string; model_id?: string }[]
  fieldRows?: { id: string; model_id: string; name: string; type: string }[]
  fieldValues?: { field_id: string; source: string; source_id: string; value: string }[]
  articleIds?: { diyname: string; id: string; title: string }[]
}

function fieldSpec(field: DetailField, sep: string): string {
  if (field.ids) return `${field.name}（关联文章 id，逗号隔开）`
  const lines = field.lines || 1
  const parts = field.parts || 1
  const shape = parts > 1 ? `每行 ${parts} 项用「${sep}」隔开` : '每行一项'
  return `${field.name}（${lines} 行，${shape}，如「${field.example || ''}」）`
}

/** 内容归位：详情页讲这一篇的板块，按规划存成文章的模型字段（text 多行），每篇都要有、条数项数要对、同栏目不能重复、关联 id 照规划 */
/** 文章标题和标题里的词（去重比对时去掉） */
function ownNames(title: string): string[] {
  const whole = title.replace(/\s+/g, '')
  const words = title.split(/[\s·・/｜|,，、()（）-]+/).map((word) => word.trim()).filter((word) => word.length >= 2)
  return [...new Set([whole, ...words])].sort((a, b) => b.length - a.length)
}

function stripNames(line: string, names: string[]): string {
  let out = line.replace(/\s+/g, '')
  for (const name of names) if (name) out = out.split(name).join('')
  return out
}

/** 原型详情页样例的主角名（标题开头、面包屑末项、评价署名），不是站点里任何一篇文章的标题 */
function sampleNames(proto: string, titles: string[]): string[] {
  const html = proto.replace(/data:[^"')\s]+/g, '')
  const plain = (text: string) => text.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').trim()
  const heads: string[] = []
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)
  if (h1) heads.push(plain(h1[1]))
  const crumb = html.match(/data-block="breadcrumb"[\s\S]*?<\/(?:nav|div|ol|ul|section)>/i)
  if (crumb) {
    const items = [...crumb[0].matchAll(/>([^<>]+)</g)].map((m) => m[1].trim()).filter((t) => t && !/^[/>›»]+$/.test(t))
    if (items.length) heads.push(items[items.length - 1])
  }
  for (const m of plain(html).matchAll(/——\s*([^\s—]{2,12})/g)) heads.push(m[1])
  const own = titles.map((title) => title.replace(/\s+/g, ''))
  const out = new Set<string>()
  for (const head of heads) {
    const first = head.split(/[：:｜|—–·・,，。、()（）]+/)[0].replace(/\s+/g, '')
    if (first.length < 2 || first.length > 12) continue
    if (own.some((title) => title.includes(first) || first.includes(title))) continue
    out.add(first)
  }
  return [...out]
}

export function detailFieldGaps(root: string, facts: Facts, protoOf?: (view: string) => string): string[] {
  const plan = readDetailFields(root)
  if (!plan || !facts.fieldRows || !facts.fieldValues) return []
  const sep = plan.sep || '｜'
  const gaps: string[] = []
  for (const [diy, spec] of Object.entries(plan.columns)) {
    const column = (facts.columnRows || []).find((row) => row.diyname === diy)
    if (!column) continue
    const modelId = String(column.model_id || '0')
    const specs = spec.fields.map((field) => fieldSpec(field, sep)).join('；')
    const head = `内容归位：栏目 ${diy} 的详情页 ${spec.detail}.html，讲这一篇的内容存在文章的模型字段里（cms_field type=text，后台是多行文本框）`
    if (modelId === '0') {
      gaps.push(`${head}，这个栏目还没挂模型。要的字段：${specs}`)
      continue
    }
    const fields = facts.fieldRows.filter((row) => row.model_id === modelId)
    const lack = spec.fields.filter((field) => !fields.some((row) => row.name === field.name))
    const wrongType = spec.fields.filter((field) => fields.some((row) => row.name === field.name && row.type !== 'text'))
    if (lack.length || wrongType.length) {
      gaps.push(
        `${head}。模型 id ${modelId} 在 cms_field 里${lack.length ? `还少字段：${lack.map((f) => f.name).join('、')}` : ''}${wrongType.length ? `${lack.length ? '；' : ''}这些字段 type 要是 text：${wrongType.map((f) => f.name).join('、')}` : ''}。字段名就用这些中文名。要的字段：${specs}`
      )
      continue
    }
    const articles = (facts.articleIds || []).filter((row) => row.diyname === diy)
    const problems: string[] = []
    const seen = new Map<string, Map<string, string>>()
    const shapes = new Map<string, { id: string; lines: Set<string> }[]>()
    const samples = protoOf ? sampleNames(protoOf(`${spec.detail}.html`), (facts.articleIds || []).map((row) => row.title)) : []
    for (const article of articles) {
      const names = ownNames(article.title)
      for (const field of spec.fields) {
        const row = fields.find((one) => one.name === field.name)
        const value = facts.fieldValues.find((one) => one.field_id === row?.id && one.source === 'article' && one.source_id === article.id)?.value || ''
        const at = `「${article.title}」(id ${article.id}) ${field.name}`
        if (field.ids) {
          const want = field.ids[article.id]
          if (!want) continue
          const have = idList(value)
          if ([...have].sort().join(',') !== [...want].sort().join(',')) problems.push(`${at} 要是 ${want.join(',')}（现在「${value.trim()}」）`)
          continue
        }
        const lines = valueLines(value)
        if (!lines.length) {
          problems.push(`${at} 是空的`)
          continue
        }
        if (field.lines && lines.length !== field.lines) problems.push(`${at} 要 ${field.lines} 行，现在 ${lines.length} 行`)
        const parts = field.parts || 1
        const bad = lines.filter((line) => lineParts(line, sep).filter(Boolean).length !== parts)
        if (bad.length) problems.push(`${at} 每行要 ${parts} 项用「${sep}」隔开，这几行不对：${bad.slice(0, 2).join(' / ').slice(0, 80)}`)
        const leaked = samples.filter((name) => value.replace(/\s+/g, '').includes(name))
        if (leaked.length) problems.push(`${at} 写的「${leaked.join('、')}」是原型样例里的名字，不是这篇的「${article.title}」，内容里的公司名、产品名要和这篇标题一致`)
        const key = lines.join('\n')
        const byField = seen.get(field.name) || new Map<string, string>()
        const dup = byField.get(key)
        if (dup) problems.push(`${at} 和 ${dup} 一样，每篇要按自己的内容写`)
        else byField.set(key, `id ${article.id}`)
        seen.set(field.name, byField)
        const mine = lines.map((line) => stripNames(line, names)).filter((line) => line.length >= 4)
        const earlier = shapes.get(field.name) || []
        if (!dup && mine.length) {
          for (const other of earlier) {
            const same = mine.filter((line) => other.lines.has(line))
            if (same.length * 2 >= mine.length) {
              problems.push(`${at} 去掉名字后有 ${same.length}/${mine.length} 行和 id ${other.id} 一样（如「${same[0].slice(0, 24)}」），是只换名字套用同一套句子，要按这篇自己的行业、产品重写`)
              break
            }
          }
        }
        earlier.push({ id: article.id, lines: new Set(mine) })
        shapes.set(field.name, earlier)
      }
    }
    if (problems.length) {
      gaps.push(
        `${head}，有 ${problems.length} 处不对：${problems.slice(0, 12).join('；')}${problems.length > 12 ? ' 等' : ''}。写在 cms_field_value：source='article'、source_id=文章 id、field_id=字段 id、model_id=${modelId}、field_value=值（多行用换行 \n 分隔）。每篇按原型 ${spec.detail}.html 这一块的结构和写法，结合这篇文章自己的标题和说明写，不要照抄原型样例（样例里的公司名、产品名也不要带进来，名字和这篇标题一致），也不要只换公司名、产品名套用同一套句子，每篇的问题、过程、成效、功能要贴合它自己的行业和产品。要的字段：${specs}`
      )
    }
  }
  return gaps
}
