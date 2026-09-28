const fs = require('fs')
const path = require('path')

const siteId = process.argv[2] || 's-mue3s1ep5gj3'
const sessionPath = path.join(process.env.APPDATA || '', 'jianzhan-zhiniao-2', 'sites', siteId, 'session.json')
if (!fs.existsSync(sessionPath)) {
  console.log(JSON.stringify({ error: 'no session', sessionPath }, null, 2))
  process.exit(1)
}

const st = fs.statSync(sessionPath)
const raw = fs.readFileSync(sessionPath, 'utf8')
let data
try {
  data = JSON.parse(raw)
} catch (e) {
  console.log(JSON.stringify({ error: 'json parse failed', mtime: st.mtime.toISOString(), size: st.size }, null, 2))
  process.exit(1)
}

const html = data.prototypeHtml || ''
const protoMsgs = Array.isArray(data.messages?.proto) ? data.messages.proto.length : 0

console.log(
  JSON.stringify(
    {
      siteId,
      sessionMtime: st.mtime.toISOString(),
      sessionBytes: st.size,
      phase: data.phase,
      brand: data.panel?.brand,
      prototypeHtmlBytes: html.length,
      prototypeHasFooter: /<footer[\s>]/i.test(html) || html.includes('class="footer"'),
      prototypeHasPlaceholder: /\{\{[a-z0-9-]+\}\}/i.test(html),
      prototypeHasDataImage: /data:image\//i.test(html),
      protoChatMessages: protoMsgs,
      lastProtoMsgRole: data.messages?.proto?.[protoMsgs - 1]?.role
    },
    null,
    2
  )
)
