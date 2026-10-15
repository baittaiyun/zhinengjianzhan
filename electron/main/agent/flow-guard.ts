import { BuildFlowService } from '../build/BuildFlowService'
import { readLocalSite } from './buildSession'

export type FlowGuardResult = { ok: true } | { ok: false; code: string; message: string }

function allowed(rel: string): boolean {
  if (/^application\/database\.php$/i.test(rel)) return false
  return /^(application|extend|public\/assets|public\/uploads|sql)\//.test(rel)
}

function norm(rel: string): string {
  return String(rel || '')
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
}

/** 确认原型之后才允许把前后台写进当前站点。不写 .env。 */
export function guardWritePath(relPath: string): FlowGuardResult {
  const rel = norm(relPath)
  if (!rel || rel.includes('..')) return { ok: false, code: 'BAD_PATH', message: '路径不合法' }
  if (/(^|\/)\.env$/i.test(rel)) return { ok: false, code: 'ENV_FORBIDDEN', message: '不写 .env' }
  if (BuildFlowService.getPhase() !== 'dev') {
    return { ok: false, code: 'PROTO_UNCONFIRMED', message: '还没进入开发，不能写站点文件' }
  }
  const site = readLocalSite()
  if (!site?.root) return { ok: false, code: 'NO_SITE', message: '还没有站点目录' }
  if (!allowed(rel)) {
    return { ok: false, code: 'BAD_PATH', message: `这一步不写 ${rel}` }
  }
  return { ok: true }
}
