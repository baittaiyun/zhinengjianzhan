import fs from 'fs'
import { auditPrototypeLinks } from '../src/utils/protoLinkGate.ts'

const siteId = process.argv[2] || 's-mue3s1ep5gj3'
const sessionPath = `${process.env.APPDATA}/jianzhan-zhiniao-2/sites/${siteId}/session.json`
const session = JSON.parse(fs.readFileSync(sessionPath, 'utf8'))
const pages = (session.prototypePages || []).map((p: { name: string; html: string }) => ({
  name: p.name,
  html: p.html || ''
}))
const panel = session.panel?.pages || []
const audit = auditPrototypeLinks(pages, panel)
if (!audit.length) {
  console.log('OK: no link issues')
  process.exit(0)
}
for (const row of audit) {
  console.log(`${row.name}: ${row.reasons.join('；')}`)
}
process.exit(1)
