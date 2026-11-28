import { nativeImage } from 'electron'

/** 镂空图：生图接口只出 JPG、没有透明底参数，所以让它出纯色绿幕底，再按绿色键抠成透明 PNG */
export const CUTOUT_PROMPT =
  '背景必须是纯色绿幕 #00FF00，完全平涂，无渐变、无阴影、无地面、无反光；主体完整不出框、四周留白；画面中不出现任何文字。'

const KEY_LO = 40
const KEY_HI = 140
const MARGIN = 0.03

/** 绿幕 → 透明 PNG：alpha 按「绿比红蓝高多少」算，边缘去绿、按绿底反推原色，再按内容裁掉四周空白 */
export function keyOutGreen(bytes: Buffer): Buffer {
  const src = nativeImage.createFromBuffer(bytes)
  const { width, height } = src.getSize()
  if (!width || !height) throw new Error('镂空：图片无法解码')
  const bmp = src.toBitmap()
  const out = Buffer.alloc(width * height * 4)
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let i = 0; i < width * height; i++) {
    const o = i * 4
    const b = bmp[o]
    let g = bmp[o + 1]
    const r = bmp[o + 2]
    const key = g - Math.max(r, b)
    let a = 1 - (key - KEY_LO) / (KEY_HI - KEY_LO)
    a = a < 0 ? 0 : a > 1 ? 1 : a
    if (g > Math.max(r, b)) g = Math.max(r, b)
    let rr = r
    let gg = g
    let bb = b
    if (a > 0.02 && a < 1) {
      rr = Math.min(255, Math.max(0, r / a))
      gg = Math.min(255, Math.max(0, (g - (1 - a) * 255) / a))
      bb = Math.min(255, Math.max(0, b / a))
    }
    out[o] = Math.round(bb * a)
    out[o + 1] = Math.round(gg * a)
    out[o + 2] = Math.round(rr * a)
    out[o + 3] = Math.round(a * 255)
    if (a > 0.03) {
      const x = i % width
      const y = (i / width) | 0
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  if (maxX < 0) throw new Error('镂空：整张图都被判成背景，没有主体')
  const mx = Math.round(width * MARGIN)
  const my = Math.round(height * MARGIN)
  const x0 = Math.max(0, minX - mx)
  const y0 = Math.max(0, minY - my)
  const x1 = Math.min(width, maxX + 1 + mx)
  const y1 = Math.min(height, maxY + 1 + my)
  const cw = x1 - x0
  const ch = y1 - y0
  const crop = Buffer.alloc(cw * ch * 4)
  for (let y = 0; y < ch; y++) out.copy(crop, y * cw * 4, ((y + y0) * width + x0) * 4, ((y + y0) * width + x1) * 4)
  return nativeImage.createFromBitmap(crop, { width: cw, height: ch }).toPNG()
}
