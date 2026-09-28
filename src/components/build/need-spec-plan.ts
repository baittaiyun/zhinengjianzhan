export type ColumnLike = { name: string; children: ColumnLike[]; flat?: boolean }
export type PageLike = { name: string; kind?: string; brief?: string }

export type PagePlan = { name: string; kind: string; summary: string; blocks: string[] }

export type ColumnPlan = {
  config: string[]
  homeBlocks: string[]
  pages: PagePlan[]
}

function isHome(node: ColumnLike) {
  return node.name.trim() === '首页'
}

function childNames(nodes: ColumnLike[]) {
  return nodes.map((node) => node.name).join('、')
}

function branchLine(node: ColumnLike): string {
  if (!node.children.length) return node.name
  const parts = node.children.map((child) => {
    if (!child.children.length) return child.name
    return `${child.name}（下面还有${childNames(child.children)}）`
  })
  return `${node.name}：${parts.join('、')}`
}

function splitBrief(brief: string): string[] {
  return brief
    .split(/[；;→]|。/)
    .map((item) => item.replace(/^从上到下[:：]?\s*/, '').trim())
    .filter(Boolean)
}

function pagePlan(node: ColumnLike, pages: PageLike[]): PagePlan {
  const hit = pages.find((item) => item.name.trim() === node.name.trim())
  if (!hit?.brief?.trim()) return { name: node.name, kind: '', summary: '', blocks: [] }
  return {
    name: node.name,
    kind: String(hit.kind || '').trim(),
    summary: hit.brief.trim(),
    blocks: splitBrief(hit.brief)
  }
}

export function buildColumnPlan(columns: ColumnLike[], pages: PageLike[] = []): ColumnPlan {
  const home = columns.find(isHome)
  const rest = columns.filter((node) => !isHome(node))
  const withChildren = rest.filter((node) => node.children.length)
  const leaves = rest.filter((node) => !node.children.length)
  const l1 = columns.map((node) => node.name).join('、')

  const config = [`导航只放一级，从左到右：${l1 || '还没有栏目'}。`]
  if (home) config.push('首页单独一项，下面不挂栏目。')
  if (withChildren.length) {
    config.push(`有下级的用下拉，名字不另起一套：${withChildren.map(branchLine).join('；')}。`)
  }
  if (leaves.length) config.push(`没有下级的一级直接打开这一页：${childNames(leaves)}。`)

  const extra = pages.filter(
    (item) => item.name.trim() && !columns.some((node) => node.name.trim() === item.name.trim())
  )
  const mapped = [...(home ? [home] : []), ...rest].map((node) => pagePlan(node, pages))
  const extras = extra.map((item) =>
    pagePlan({ name: item.name, children: [] }, pages)
  )
  const homeHit = pages.find((item) => item.name.trim() === (home?.name || '首页'))
  return {
    config,
    homeBlocks: homeHit?.brief ? splitBrief(homeHit.brief) : [],
    pages: [...mapped, ...extras]
  }
}
