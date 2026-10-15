/** 页面用到、但所有 <style> 里都没写规则的 class */

const STATE_CLASS = /^(active|current|show|open|on|hidden|selected|disabled|is-[\w-]+|js-[\w-]+)$/

export function pageStyleText(html: string): string {
  return [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n')
}

function cssClassNames(css: string): Set<string> {
  const text = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/url\([^)]*\)/gi, '')
    .replace(/(["'])(?:\\.|(?!\1)[^\\])*\1/g, '""')
  return new Set([...text.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)].map((m) => m[1]))
}

function htmlClassNames(html: string): string[] {
  const body = html.replace(/<(style|script|header|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  const names = new Set<string>()
  for (const m of body.matchAll(/\bclass\s*=\s*(["'])([^"']*)\1/gi)) {
    for (const name of m[2].split(/\s+/)) {
      if (name && !name.includes('{') && !STATE_CLASS.test(name)) names.add(name)
    }
  }
  return [...names]
}

export function missingCssClasses(html: string): { used: number; missing: string[] } {
  const styled = cssClassNames(pageStyleText(html))
  const used = htmlClassNames(html)
  return { used: used.length, missing: used.filter((name) => !styled.has(name)) }
}

/** 缺样式的 class 超过 5 个且超过两成，判为这页的 CSS 没写全 */
export function cssGap(html: string): string[] {
  const { used, missing } = missingCssClasses(html)
  return missing.length > 5 && missing.length > used * 0.2 ? missing : []
}

/** 补丁 CSS 放进 <head> 末尾，作为本页自己的一段 <style> */
export function appendPageStyle(html: string, css: string): string {
  const tag = `<style>\n${css.trim()}\n</style>`
  if (/<\/head>/i.test(html)) return html.replace(/<\/head>/i, () => `${tag}</head>`)
  return html.replace(/<body([^>]*)>/i, (m) => `${tag}${m}`)
}

/** 模型回的补丁：去掉代码块和 style 标签，去掉重定义的 :root 和全局元素选择器 */
export function cleanPatchCss(raw: string): string {
  const fenced = [...raw.matchAll(/```(?:css)?\s*([\s\S]*?)```/gi)].map((m) => m[1])
  let css = (fenced.length ? fenced.join('\n') : raw).replace(/<\/?style\b[^>]*>/gi, '')
  css = css.replace(/(^|[}\s;])\s*(:root|html|body)\s*\{[^{}]*\}/gi, '$1')
  return css.trim()
}
