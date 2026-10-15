/** 右下角返回顶部、微信客服按钮和进场动效：程序在保存每页时统一加，每页同一套。 */
const WECHAT_PATH = 'M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.596-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.98c0-3.21-2.931-5.837-6.656-6.088V8.89c-.135-.01-.27-.027-.407-.03zm-2.53 3.274c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.969-.982z'
const START = '<!--jz-float-->'
const END = '<!--/jz-float-->'
const AI_TOP = /<(button|a)\b[^>]*(?:aria-label="返回顶部"|(?:class|id)="[^"]*\b(?:back-?to-?top|backtop|go-?top|to-?top|scroll-?top)\b[^"]*")[^>]*>[\s\S]*?<\/\1>/gi

const CSS = `.jz-reveal .jz-rv{opacity:0;transform:translateY(24px);transition:opacity .6s ease,transform .6s ease}
.jz-reveal .jz-rv.jz-in{opacity:1;transform:none}
.jz-float{position:fixed;right:20px;bottom:24px;z-index:900;display:flex;flex-direction:column;gap:10px;align-items:flex-end}
.jz-float-btn{width:48px;height:48px;padding:0;border:0;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#fff;color:var(--primary,#1f2937);box-shadow:0 6px 18px rgba(0,0,0,.14);cursor:pointer}
.jz-float-btn svg{width:24px;height:24px}
.jz-top{opacity:0;visibility:hidden;transform:translateY(8px);transition:opacity .25s,transform .25s,visibility .25s}
.jz-top.jz-show{opacity:1;visibility:visible;transform:none}
.jz-wx{position:relative}
.jz-wx-card{position:absolute;right:60px;bottom:0;width:168px;padding:12px;background:#fff;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.16);text-align:center;font-size:13px;color:#333;opacity:0;visibility:hidden;transform:translateX(8px);transition:opacity .2s,transform .2s,visibility .2s}
.jz-wx:hover .jz-wx-card,.jz-wx.jz-open .jz-wx-card{opacity:1;visibility:visible;transform:none}
.jz-wx-qr{width:144px;height:144px;margin:0 auto 8px;display:flex;align-items:center;justify-content:center;background:#f3f4f6;color:#9ca3af}
.jz-wx-qr img{width:100%;height:100%;object-fit:contain}
.jz-wx-card .jz-wx-id{margin-top:4px;font-size:12px;color:#666}
.jz-wx-card p{margin:0}
@media (max-width:720px){.jz-float{right:12px;bottom:16px}.jz-float-btn{width:44px;height:44px}}
@media (prefers-reduced-motion:reduce){.jz-reveal .jz-rv{opacity:1;transform:none;transition:none}}`

const JS = `(function(){var d=document,top=d.querySelector('.jz-top'),still=matchMedia('(prefers-reduced-motion: reduce)').matches;
function onScroll(){if(top)top.classList.toggle('jz-show',scrollY>innerHeight)}
addEventListener('scroll',onScroll,{passive:true});onScroll();
if(top)top.addEventListener('click',function(){scrollTo({top:0,behavior:still?'auto':'smooth'})});
var wx=d.querySelector('.jz-wx-btn');if(wx)wx.addEventListener('click',function(){wx.parentNode.classList.toggle('jz-open')});
if(still||!('IntersectionObserver' in window))return;
var list=[].slice.call(d.querySelectorAll('section')).filter(function(s){return !(s.parentElement&&s.parentElement.closest('section'))&&!s.closest('header,footer')});
if(!list.length)return;
d.documentElement.classList.add('jz-reveal');
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('jz-in');io.unobserve(e.target)}})},{rootMargin:'0px 0px -8% 0px'});
list.forEach(function(s){s.classList.add('jz-rv');io.observe(s)})})();`

const TOP_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>'
export const WECHAT_SVG = `<svg viewBox="0 0 24 24" width="24" height="24" fill="#07C160" aria-hidden="true"><path d="${WECHAT_PATH}"/></svg>`

export function needsWechat(needText: string): boolean {
  return /微信|wechat|weixin/i.test(needText)
}

export type WechatKit = { qr: string; id: string } | null

/** 占位二维码：程序画的假码，扫不出来，中间标「示例」 */
function placeholderQr(): string {
  const parts: string[] = []
  let seed = 7
  const inFinder = (x: number, y: number) => (x < 8 && y < 8) || (x > 16 && y < 8) || (x < 8 && y > 16)
  for (let y = 0; y < 25; y++) {
    for (let x = 0; x < 25; x++) {
      if (inFinder(x, y)) continue
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      if ((seed >> 16) & 1) parts.push(`M${x} ${y}h1v1h-1z`)
    }
  }
  for (const [x, y] of [[0, 0], [18, 0], [0, 18]]) parts.push(`M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}h5v5h-5zM${x + 2} ${y + 2}h3v3h-3z`)
  const text = encodeURIComponent('示例')
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='-2 -2 29 29'><rect x='-2' y='-2' width='29' height='29' fill='white'/><path fill='black' fill-rule='evenodd' d='${parts.join('')}'/><rect x='7' y='9.5' width='11' height='6' fill='white'/><text x='12.5' y='14' font-size='4' text-anchor='middle' fill='red'>${text}</text></svg>`
  return `data:image/svg+xml;utf8,${svg}`
}

const PLACEHOLDER_QR = placeholderQr()

function floatKit(wx: WechatKit): string {
  const id = wx ? wx.id.replace(/[<>"&{}]/g, '').trim() : ''
  const box = wx
    ? `<div class="jz-wx"><button type="button" class="jz-float-btn jz-wx-btn" aria-label="微信咨询">${WECHAT_SVG}</button><div class="jz-wx-card"><div class="jz-wx-qr" data-site="qrcode"><img src="${wx.qr || PLACEHOLDER_QR}" alt="微信二维码"></div><p>扫码加微信咨询</p>${id ? `<p class="jz-wx-id">微信号：<span data-site="wechat">${id}</span></p>` : ''}</div></div>`
    : ''
  return `${START}<style>${CSS}</style><div class="jz-float">${box}<button type="button" class="jz-float-btn jz-top" aria-label="返回顶部">${TOP_SVG}</button></div><script>${JS}</script>${END}`
}

/** 去掉旧的一套和设计师自己写的返回顶部，再在 </body> 前放一套新的 */
export function fixFloat(html: string, wechat: WechatKit | boolean): string {
  let out = html
  for (;;) {
    const from = out.indexOf(START)
    const to = from < 0 ? -1 : out.indexOf(END, from)
    if (to < 0) break
    out = out.slice(0, from) + out.slice(to + END.length)
  }
  out = out.replace(AI_TOP, '')
  const kit = floatKit(wechat === true ? { qr: '', id: '' } : wechat || null)
  const at = out.search(/<\/body>/i)
  return at < 0 ? out + kit : out.slice(0, at) + kit + out.slice(at)
}

/** 交给 AI 重写一块前，把程序管的悬浮按钮和内嵌图片换成占位，写回时再换回来 */
export function packPart(part: string): { text: string; keep: string[] } {
  const keep: string[] = []
  const hold = (raw: string) => `jz-keep-${keep.push(raw) - 1}`
  let text = part
  for (;;) {
    const from = text.indexOf(START)
    const to = from < 0 ? -1 : text.indexOf(END, from)
    if (to < 0) break
    text = text.slice(0, from) + `<!--${hold(text.slice(from, to + END.length))}-->` + text.slice(to + END.length)
  }
  text = text.replace(/data:[a-z]+\/[\w.+-]+;base64,[A-Za-z0-9+/=]{200,}/g, (raw) => hold(raw))
  return { text, keep }
}

export function unpackPart(out: string, keep: string[]): string {
  let html = out.replace(/(<!--)?jz-keep-(\d+)(-->)?/g, (hit, open: string, i: string, close: string) => {
    const raw = keep[Number(i)]
    if (raw === undefined) return hit
    return raw.startsWith(START) ? raw : `${open || ''}${raw}${close || ''}`
  })
  const lost = keep.filter((raw) => raw.startsWith(START) && !html.includes(raw)).join('')
  if (lost) {
    const at = html.lastIndexOf('</')
    html = at < 0 ? html + lost : html.slice(0, at) + lost + html.slice(at)
  }
  return html
}

const WX_ON = '右下角加上微信客服按钮'
const WX_OFF = '去掉右下角微信客服按钮'

/** 对话里要加或去掉微信客服，返回一条改动记录；跟微信客服无关返回空 */
export function wechatChangeLine(userText: string): string {
  if (!/微信/.test(userText) || !/客服|按钮|悬浮|咨询/.test(userText)) return ''
  const off = /不要|不用|去掉|删掉|删除|取消|关掉|隐藏|拿掉/.test(userText)
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const at = `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  return `已改动 全站：${off ? WX_OFF : WX_ON}（用户要求，${at}）`
}

/** 改动记录里最后一次说的为准，没说过就看需求里有没有微信 */
export function wantWechat(panel: { protoChanges?: string; wechatMode?: string }): boolean {
  if (panel.wechatMode === 'none') return false
  if (panel.wechatMode === 'client' || panel.wechatMode === 'placeholder') return true
  const rows = (panel.protoChanges || '').split('\n').filter((row) => row.includes(WX_ON) || row.includes(WX_OFF))
  const last = rows[rows.length - 1]
  if (last) return last.includes(WX_ON)
  return needsWechat(JSON.stringify(panel))
}

/** qrSrc 是用户在需求面板传的二维码，空就用占位码 */
export function wechatKit(panel: { protoChanges?: string; wechatMode?: string; wechat?: string }, qrSrc: string): WechatKit {
  return wantWechat(panel) ? { qr: qrSrc, id: panel.wechat || '' } : null
}
