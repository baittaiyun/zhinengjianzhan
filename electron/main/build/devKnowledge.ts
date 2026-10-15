export type DocTier = 'official' | 'extra'
export type DocText = { name: string; text: string; tier?: DocTier }
export type DocHit = { score: number; name: string; title: string; body: string; tier: DocTier }

function terms(query: string): string[] {
  const out = new Set<string>()
  for (const word of query.match(/[A-Za-z0-9_./-]{2,}/g) || []) out.add(word.toLowerCase())
  for (const phrase of query.match(/[\u4e00-\u9fff]{2,}/g) || []) {
    out.add(phrase)
    if (phrase.length > 6) {
      for (let i = 0; i < phrase.length - 1; i += 2) out.add(phrase.slice(i, i + 2))
    }
  }
  return [...out]
}

function sections(doc: DocText): { title: string; body: string }[] {
  const rows = doc.text.replace(/\r\n/g, '\n').split(/\n(?=##\s)/)
  return rows
    .map((row) => {
      const title = (row.match(/^#{1,3}\s+(.+)/) || [])[1] || doc.name
      return { title: title.trim(), body: row.trim() }
    })
    .filter((row) => row.body)
}

/** 按缺项里的词找段落，分数从高到低。 */
export function findHits(docs: DocText[], query: string): DocHit[] {
  const keys = terms(query)
  const hits: DocHit[] = []
  for (const doc of docs) {
    for (const section of sections(doc)) {
      const hay = section.body.toLowerCase()
      let score = 0
      for (const key of keys) if (hay.includes(key.toLowerCase())) score += key.length > 8 ? 3 : 1
      if (score > 0) hits.push({ score, name: doc.name, title: section.title, body: section.body, tier: doc.tier || 'official' })
    }
  }
  return hits.sort((a, b) => b.score - a.score)
}

function showHit(hit: DocHit): string {
  const body = hit.body.length > 1500 ? `${hit.body.slice(0, 1500)}\n…` : hit.body
  return `来自 ${hit.name} · ${hit.title}\n${body}`
}

/** 用缺项里的词，到已经写好的资料里找对得上的原文。 */
export function searchDocs(docs: DocText[], query: string, limit = 4): string {
  if (!terms(query).length) return '没有给出要查的词。'
  const picked = findHits(docs, query).slice(0, limit)
  if (!picked.length) return '资料里没有和这句对得上的段落。'
  return picked.map(showHit).join('\n\n')
}

/** 先给官方文档的段落，官方没写到的再给补充规范。 */
export function searchOfficialFirst(docs: DocText[], query: string): { text: string; hits: DocHit[] } {
  if (!terms(query).length) return { text: '没有给出要查的词。', hits: [] }
  const all = findHits(docs, query)
  const official = all.filter((hit) => hit.tier === 'official').slice(0, 3)
  const extra = all.filter((hit) => hit.tier === 'extra').slice(0, official.length ? 2 : 4)
  const parts: string[] = []
  if (official.length) parts.push('【官方文档】写法以这里为准。', ...official.map(showHit))
  else parts.push('【官方文档】没有写到这句。')
  if (extra.length) parts.push('【补充规范】只管官方没写到的地方；和官方说法不一样时，按官方。', ...extra.map(showHit))
  if (!official.length && !extra.length) parts.push('补充规范里也没有。换缺项里的报错原话、函数名、字段名再查，不要靠猜写。')
  return { text: parts.join('\n\n'), hits: [...official, ...extra] }
}
