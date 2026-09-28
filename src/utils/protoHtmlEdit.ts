export type ProtoElementPatch =
  | { kind: 'text'; value: string }
  | { kind: 'img'; value: string }

function serializeDoc(doc: Document): string {
  const dt = doc.doctype
  const dtStr = dt ? `<!DOCTYPE ${dt.name}>\n` : '<!DOCTYPE html>\n'
  return dtStr + doc.documentElement.outerHTML
}

/** 为 body 内节点打上稳定 id，便于选中后写回 HTML */
export function stampEditIds(html: string): string {
  if (!html.includes('<') || typeof DOMParser === 'undefined') return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  if (!doc.body) return html
  let n = 0
  doc.body.querySelectorAll('[data-jz-edit-id]').forEach((el) => {
    const matched = /^e(\d+)$/.exec(el.getAttribute('data-jz-edit-id') || '')
    if (matched) n = Math.max(n, Number(matched[1]) + 1)
  })
  doc.body.querySelectorAll('*').forEach((el) => {
    if (!el.getAttribute('data-jz-edit-id')) el.setAttribute('data-jz-edit-id', `e${n++}`)
  })
  return serializeDoc(doc)
}

function escapeAttr(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function placeFillImage(el: Element, url: string) {
  const raw = url.trim()
  if (!raw) return
  if (el.tagName === 'IMG') {
    el.setAttribute('src', raw)
    return
  }
  el.querySelector(':scope > img[data-jz-replaced]')?.remove()
  const prevRaw = el.getAttribute('style') || ''
  const prev = (prevRaw.length > 800 ? '' : prevRaw)
    .replace(/background-image\s*:\s*(?:[^;"]|"(?:\\.|[^"])*"|'(?:\\.|[^'])*')*;?/gi, '')
    .replace(/background\s*:\s*(?:[^;"]|"(?:\\.|[^"])*"|'(?:\\.|[^'])*')*;?/gi, '')
    .trim()
    .replace(/^;+|;+$/g, '')
  el.setAttribute('style', `${prev ? `${prev};` : ''}position:relative;background-image:none !important`)
  const img = el.ownerDocument.createElement('img')
  img.setAttribute('data-jz-replaced', '1')
  img.setAttribute('alt', '')
  img.setAttribute('src', raw)
  img.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block')
  el.appendChild(img)
}

function looksLikeIcon(img: Element): boolean {
  const w = Number(img.getAttribute('width') || 0)
  const h = Number(img.getAttribute('height') || 0)
  return (w > 0 && w < 48) || (h > 0 && h < 48)
}

export function applyImageToElement(el: Element, url: string): void {
  const raw = url.trim()
  if (!raw) return
  if (el.tagName === 'IMG') {
    el.setAttribute('src', raw)
    return
  }
  const replaced = el.querySelector(':scope > img[data-jz-replaced]')
  if (replaced) {
    replaced.setAttribute('src', raw)
    return
  }
  const imgs = [...el.querySelectorAll('img')].filter((img) => !looksLikeIcon(img))
  if (imgs.length === 1) {
    imgs[0].setAttribute('src', raw)
    return
  }
  const styled = [...el.querySelectorAll('*'), el].find((node) => /url\(/i.test(node.getAttribute('style') || ''))
  placeFillImage(styled || el, raw)
}

export function patchHtmlByEditId(html: string, editId: string, patch: ProtoElementPatch): string {
  if (!editId || !html.includes('<') || typeof DOMParser === 'undefined') return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const el = doc.querySelector(`[data-jz-edit-id="${escapeAttr(editId)}"]`)
  if (!el) return html
  if (patch.kind === 'text') {
    if (el.querySelector(':scope > *')) return html
    el.textContent = patch.value
  } else if (patch.kind === 'img') {
    applyImageToElement(el, patch.value)
  }
  return serializeDoc(doc)
}
