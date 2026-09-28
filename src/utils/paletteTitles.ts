export type PaletteTitleSet = { title?: string; colors: unknown[] }

export function inferPaletteTitlesFromAnswer(answer: string, count: number): string[] {
  if (count <= 0 || !answer.trim()) return []

  const normalize = (chunk: string): string[] =>
    chunk
      .split(/[、，,]/)
      .map((s) => s.trim().replace(/各一套$/u, '').replace(/一套$/u, '').replace(/^各/u, '').trim())
      .filter((s) => s.length >= 2 && s.length <= 14)

  const colon = answer.match(/[：:]\s*([^。！？\n]+)/)
  if (colon) {
    const parts = normalize(colon[1])
    if (parts.length >= count) return parts.slice(0, count)
  }

  const afterSet = answer.match(/三套[^。！？\n]*?[，,]\s*([^。！？\n]+)/)
  if (afterSet) {
    const parts = normalize(afterSet[1])
    if (parts.length >= count) return parts.slice(0, count)
  }

  return []
}

/** 回答里已经承诺出了三套色，但提交数据可能漏了 palettes。 */
export function promisesPaletteBlocks(answer: string): boolean {
  const text = answer.replace(/\s/g, '')
  return /(?:出了|重新出|换(?:了|一)?套).{0,24}(?:配色|颜色|色块)|三套.{0,16}(?:配色|颜色|色块)|颜色都在|色块在|出了.{0,12}三套|三套.{0,12}都在|第一套.{0,80}第二套.{0,80}第三套/.test(
    text
  )
}

export function enrichPaletteTitles<T extends PaletteTitleSet>(sets: T[], answer: string): T[] {
  const inferred = inferPaletteTitlesFromAnswer(answer, sets.length)
  return sets.map((set, i) => {
    const existing = (set.title || '').trim()
    const title = existing || inferred[i] || `第 ${i + 1} 套`
    return { ...set, title }
  })
}
