/**
 * 清空指定站点的原型 HTML，回到「需求」阶段（保留 panel）。
 * node scripts/reset-site-proto.cjs [siteId]
 */
const fs = require('fs')
const path = require('path')

const siteId = process.argv[2] || 's-mue3s1ep5gj3'
const sessionPath = path.join(process.env.APPDATA || '', 'jianzhan-zhiniao-2', 'sites', siteId, 'session.json')

if (!fs.existsSync(sessionPath)) {
  console.error('找不到 session:', sessionPath)
  process.exit(1)
}

const data = JSON.parse(fs.readFileSync(sessionPath, 'utf8'))
const before = (data.prototypeHtml || '').length
data.prototypeHtml = ''
data.prototypePages = []
data.phase = 'need'
if (data.messages && typeof data.messages === 'object') {
  data.messages.proto = []
}
fs.writeFileSync(sessionPath, JSON.stringify(data, null, 2), 'utf8')
console.log(
  JSON.stringify(
    { siteId, clearedPrototypeBytes: before, phase: data.phase, brand: data.panel?.brand },
    null,
    2
  )
)
