import { enrichPaletteTitles, promisesPaletteBlocks } from '../../../src/utils/paletteTitles'
import { styleOfferPalettes, visualStyleByTitle } from '../../../src/components/build/visual-styles'
import {
  currentSelectedPaletteId,
  rememberSelectedPalette,
  withPaletteIds,
  type ChatMsg,
  type ChatPalette,
  type NeedPanelState
} from './buildSession'
import { asColumns, stripMarkdownJsonFence } from './needOutcomeParse'

const PALETTE_LABELS = ['主色', '辅助色', '点缀色'] as const

export function normalizeHex(color: string): string {
  const matched = color.trim().match(/^#?([0-9a-fA-F]{6})$/)
  return matched ? `#${matched[1].toUpperCase()}` : ''
}

function mapPaletteColors(colors: unknown[]): ChatPalette['colors'] {
  const out: ChatPalette['colors'] = []
  for (const sw of colors) {
    if (out.length >= 3) break
    const one =
      sw && typeof sw === 'object'
        ? (sw as { label?: unknown; color?: unknown; value?: unknown; hex?: unknown })
        : null
    const color = normalizeHex(String(one?.color || one?.value || one?.hex || sw || ''))
    if (!color) continue
    let label = String(one?.label || '').trim()
    if (!/(主色|辅助|点缀)/.test(label)) label = PALETTE_LABELS[out.length]
    out.push({ label, color })
  }
  return out
}

export function asPalettes(value: unknown): ChatPalette[] | undefined {
  if (!Array.isArray(value)) return undefined
  const sets: ChatPalette[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const row = item as {
      title?: unknown
      name?: unknown
      colors?: unknown
      primary?: unknown
      secondary?: unknown
      accent?: unknown
    }
    const rawColors = Array.isArray(row.colors)
      ? row.colors
      : row.colors && typeof row.colors === 'object'
        ? Object.entries(row.colors as Record<string, unknown>).map(([label, color]) => ({ label, color }))
        : [row.primary, row.secondary, row.accent]
    const colors = mapPaletteColors(rawColors)
    const title = String(row.title || row.name || '').trim()
    if (colors.length) sets.push({ title, colors })
  }
  return sets.length ? sets : undefined
}

export function parsePalettesFromText(raw: string): ChatPalette[] | undefined {
  const sets: ChatPalette[] = []
  for (const line of raw.split(/\n+/)) {
    const colors = [...line.matchAll(/#[0-9a-fA-F]{6}\b/g)].map((match) => match[0])
    if (colors.length < 3) continue
    const beforeColor = line.slice(0, line.indexOf(colors[0]))
    const title =
      beforeColor
        .replace(/^(?:方案|Scheme)\s*\d+\s*[：:.\-、]?\s*/i, '')
        .replace(/^\d+\s*[.、]\s*/, '')
        .replace(/[—–\-：:，,·\s]+$/g, '')
        .trim() || `第 ${sets.length + 1} 套`
    sets.push({
      title,
      colors: colors.slice(0, 3).map((color, index) => ({
        label: PALETTE_LABELS[index],
        color: normalizeHex(color)
      }))
    })
    if (sets.length >= 3) break
  }
  return sets.length ? sets : undefined
}

export function userAskedPalettes(userText: string): boolean {
  return /重新|从新|换一套|换套|重做|再来|配色|出.*套/.test(userText.replace(/\s/g, ''))
}

export function needsPaletteResubmit(userText: string, answer: string, palettes?: ChatPalette[]): boolean {
  if (palettes?.length) return false
  return userAskedPalettes(userText) || promisesPaletteBlocks(answer)
}

function palettesFromData(data: Record<string, unknown> | null): ChatPalette[] | undefined {
  if (!data) return undefined
  const nested = data.panel && typeof data.panel === 'object' ? (data.panel as Record<string, unknown>).palettes : undefined
  return asPalettes(data.palettes) || asPalettes(nested)
}

export function applyChatExtras(message: ChatMsg, data: Record<string, unknown> | null): void {
  if (!data) return
  const palettes = palettesFromData(data)
  message.palettes = palettes?.length ? enrichPaletteTitles(palettes, message.text) : palettes
  message.columns = asColumns(data.columns) || asColumns(
    data.panel && typeof data.panel === 'object' ? (data.panel as Record<string, unknown>).columns : undefined
  )
}

export function isStyleAsk(text: string): boolean {
  const compact = text.replace(/\s/g, '')
  return compact.includes('干净专业') && compact.includes('科技深色') && compact.includes('商务简约') && compact.includes('活力现代')
}

export function attachFixedStylePalettes(message: ChatMsg): void {
  message.palettes = withPaletteIds(message.id || 'm0', styleOfferPalettes())
}

export function shouldForceStylePalettes(panel: NeedPanelState, message: ChatMsg, userText: string): boolean {
  if (panel.styleId) return false
  if (userAskedPalettes(userText)) return false
  return isStyleAsk(message.text || '')
}

export function latestDisplayedPalettes(history: ChatMsg[]): ChatPalette[] {
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const palettes = history[i].palettes
    if (palettes?.length) return palettes
  }
  return []
}

function selectedField(data: Record<string, unknown> | null, key: string): string {
  if (!data) return ''
  if (typeof data[key] === 'string') return String(data[key]).trim()
  const panel = data.panel
  if (panel && typeof panel === 'object') {
    const nested = (panel as Record<string, unknown>)[key]
    if (typeof nested === 'string') return nested.trim()
  }
  return ''
}

export function selectedPaletteId(data: Record<string, unknown> | null): string {
  return selectedField(data, 'selectedPaletteId')
}

export function selectedPaletteTitle(data: Record<string, unknown> | null): string {
  return selectedField(data, 'selectedPaletteTitle')
}

export function findPaletteById(history: ChatMsg[], id: string): ChatPalette | undefined {
  if (!id) return undefined
  for (const item of history) {
    const hit = item.palettes?.find((palette) => palette.id === id)
    if (hit) return hit
  }
  return undefined
}

function stripPatchColors(patch: Partial<NeedPanelState> | null): Partial<NeedPanelState> | null {
  if (!patch?.colors) return patch
  const next = { ...patch }
  delete next.colors
  return Object.keys(next).length ? next : null
}

function writePickedColors(patch: Partial<NeedPanelState> | null, picked: ChatPalette): Partial<NeedPanelState> {
  const next = patch || {}
  next.colors = picked.colors.map((color) => ({ ...color }))
  const style = visualStyleByTitle(picked.title || '')
  if (style) next.styleId = style.id
  return next
}

function sameColors(
  actual: NeedPanelState['colors'],
  expected: ChatPalette['colors']
): { ok: true } | { ok: false; detail: string } {
  if (actual.length !== expected.length) {
    return { ok: false, detail: `应提交 ${expected.length} 颗颜色，实际提交 ${actual.length} 颗` }
  }
  for (let i = 0; i < expected.length; i += 1) {
    const actualColor = normalizeHex(String(actual[i]?.color || ''))
    const expectedColor = normalizeHex(String(expected[i]?.color || ''))
    if (actualColor !== expectedColor) {
      return {
        ok: false,
        detail: `${PALETTE_LABELS[i] || `第 ${i + 1} 色`}应为 ${expectedColor}，实际为 ${actualColor || '无效色号'}`
      }
    }
  }
  return { ok: true }
}

export function reconcilePaletteSubmission(
  history: ChatMsg[],
  data: Record<string, unknown> | null,
  patch: Partial<NeedPanelState> | null
): Partial<NeedPanelState> | null {
  const displayed = latestDisplayedPalettes(history)
  const id = selectedPaletteId(data)
  if (id) {
    const picked = findPaletteById(history, id)
    return picked ? writePickedColors(patch, picked) : stripPatchColors(patch)
  }

  const title = selectedPaletteTitle(data)
  if (title) {
    const picked = displayed.find((palette) => palette.title.trim() === title)
    return picked ? writePickedColors(patch, picked) : stripPatchColors(patch)
  }

  const submitted = patch?.colors
  if (!submitted?.length || !displayed.length) return patch
  if (displayed.some((palette) => sameColors(submitted, palette.colors).ok)) return patch
  return stripPatchColors(patch)
}

export function parsePaletteJson(raw: string): ChatPalette[] | undefined {
  const text = stripMarkdownJsonFence(raw)
  const candidates = [text]
  const object = text.match(/\{[\s\S]*\}/)?.[0]
  const array = text.match(/\[[\s\S]*\]/)?.[0]
  if (object && object !== text) candidates.push(object)
  if (array && array !== text) candidates.push(array)
  for (const candidate of candidates) {
    try {
      const value = JSON.parse(candidate) as unknown
      const palettes = asPalettes(
        Array.isArray(value)
          ? value
          : value && typeof value === 'object'
            ? (value as Record<string, unknown>).palettes
            : undefined
      )
      if (palettes?.length) return palettes
    } catch {
      /* try next */
    }
  }
  return undefined
}

export { currentSelectedPaletteId, rememberSelectedPalette, withPaletteIds }
