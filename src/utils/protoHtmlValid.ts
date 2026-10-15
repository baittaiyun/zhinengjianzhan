export function isStubPrototypeHtml(html: string): boolean {
  return html.includes('header,section,footer{padding:48px')
}
export function isCompletePrototypeHtml(html: string): boolean {
  const doc = html.trim()
  if (doc.length < 200) return false
  if (!/<!DOCTYPE/i.test(doc) && !/<html[\s>]/i.test(doc)) return false
  if (!/<body[\s>]/i.test(doc)) return false
  if (!/<\/html>/i.test(doc)) return false
  const styleOpen = (doc.match(/<style[\s>]/gi) || []).length
  const styleClose = (doc.match(/<\/style>/gi) || []).length
  if (styleOpen !== styleClose) return false
  return true
}

export function hasSiteHeader(html: string): boolean {
  if (/<header[\s>]/i.test(html)) return true
  return /class=["'][^"']*\b(site-header|nav-main|main-nav)\b/i.test(html)
}

/** 引语、插图、文章卡里的 <footer> 不是网站页脚 */
export function hasSiteFooter(html: string): boolean {
  const page = html.replace(/<(blockquote|figure|article|aside)\b[\s\S]*?<\/\1>/gi, '')
  return /<footer[\s>]/i.test(page) || /class=["'][^"']*\bfooter\b/i.test(page)
}

/** 可交付的一页：结构闭合，且含导航与页脚（配图前允许 {{占位}}） */
export function isDeliverablePrototypeHtml(html: string): boolean {
  return isCompletePrototypeHtml(html) && hasSiteHeader(html) && hasSiteFooter(html)
}

/** 正文里还有未替换的图片占位（不含 style 里的渐变占位） */
export function hasPendingImagePlaceholder(html: string): boolean {
  const outside = html
    .split(/(<style[\s>][\s\S]*?<\/style>)/gi)
    .filter((part) => !/^<style/i.test(part))
    .join('')
  return /\{\{[a-z0-9-]+\}\}/i.test(outside)
}

export function hasRenderedImage(html: string): boolean {
  return /data:image\//i.test(html) || /<img\b[^>]*\ssrc=["']https?:/i.test(html)
}

/** 配图之后才算验收通过：页完整、无占位、至少一张真图 */
export function isAcceptedPrototypeHtml(html: string): boolean {
  return isDeliverablePrototypeHtml(html) && !hasPendingImagePlaceholder(html) && hasRenderedImage(html)
}
