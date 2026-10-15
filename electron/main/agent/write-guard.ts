import type { FlowGuardResult } from './flow-guard'

export type WriteStage = 'inventory' | 'backend' | 'data' | 'front' | 'copy' | ''

function norm(rel: string): string {
  return String(rel || '')
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .toLowerCase()
}

/**
 * 官方允许直接带中文的三种：__()、success、error、result，以及 throw。
 * 后台模型字段名（或其中一段）是取数据用的键，不是文案，也放行。
 */
function ellipsisPage(text: string): boolean {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const dotted = lines.filter((line) => /^\.{3}/.test(line) || /\.{3}\s*\{/.test(line) || /\{\$[^}]+\}\s*\.{3}/.test(line))
  return dotted.length > 0 && dotted.length * 3 >= lines.length
}

function dumpedThinking(text: string): boolean {
  const plain = text
    .replace(/\{[\s\S]*?\}/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, ' ')
  if (/\b(I need to|I should|Hmm wait|So the work|is attached|not attached|Let me)\b/i.test(plain)) return true
  const words = plain.match(/\b(I|we|should|must|attached|however|probably)\b/gi) || []
  return words.length >= 8
}

/** 禁止模型写入 .env。.env.sample 只是示例，不参与运行。 */
export function guardEnvPath(relPath: string): FlowGuardResult | null {
  const rel = norm(relPath)
  if (/(^|\/)\.env(\.|$)/i.test(rel) && !/(^|\/)\.env\.sample$/i.test(rel)) {
    return {
      ok: false,
      code: 'ENV_FORBIDDEN',
      message:
        '禁止写入 .env。数据库连接由安装写入 application/database.php，用宝塔里这个库的账号，开发不要改。调试开关写 application/config.php 的 app_debug。'
    }
  }
  return null
}

/**
 * 写入前的站点硬检查（jzcms 站点）。开发只许写结构清单和 application/index/view/jz/ 下的模板。
 */
export function guardSiteWrite(relPath: string, content: string, _stage: WriteStage = 'front', _fieldNames: string[] = []): FlowGuardResult {
  const rel = norm(relPath)
  const text = String(content ?? '')
  if (rel === 'runtime/jz/site.json') return { ok: true }
  if (!/^application\/index\/view\/jz\/(?:[\w-]+\/)*[\w-]+\.html$/.test(rel)) {
    return {
      ok: false,
      code: 'JZ_ONLY',
      message: '后台由 jzcms 提供。开发只许写 runtime/jz/site.json（结构清单）和 application/index/view/jz/ 下的模板；不许写 PHP、SQL、后台 JS/CSS，也不许改 addons/jzcms。'
    }
  }
  if (dumpedThinking(text) || ellipsisPage(text)) {
    return {
      ok: false,
      code: 'NOT_A_PAGE',
      message: '页面文件里只能是模板。思考过程不要写进文件，也不能用省略号代替页面。这一份不算交成。'
    }
  }
  if (/<\?php|\{php\}|Db::|cms_(?:column|field|page_text|article)/i.test(text)) {
    return {
      ok: false,
      code: 'JZ_TAGS_ONLY',
      message: '模板里不许写 PHP，也不许用旧的 cms_* 表。取数据只用 {jz:*} 标签，写法见 jzcms-tags.md。'
    }
  }
  return { ok: true }
}
