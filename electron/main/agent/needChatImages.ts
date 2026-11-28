import { generateChatImage } from '../model/generateImage'
import { saveChatImage, type ChatImage, type ChatMsg, type NeedPanelState } from './buildSession'
import { imageRequestsFromData } from './needOutcomeParse'
import { VISUAL_STYLES } from '../../../src/components/build/visual-styles'

export const HERO_TITLE = '第一套 Hero'
export const BANNER_TITLE = '第二套 Banner'

function stripDesignerAsides(text: string): string {
  return text
    .replace(/（给设计师看的：[\s\S]*?）\s*/g, '')
    .replace(/给设计师看的[：:][\s\S]*?(?=(?:\n\s*第[一二]套|\n\s*你看中|$))/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** 模型没交 images 时，程序按这个站写两张样图说明，不靠回答里的原句 */
export function defaultFirstScreenRequests(panel: NeedPanelState): { title: string; prompt: string }[] {
  const style = VISUAL_STYLES.find((item) => item.id === panel.styleId)
  const tone = style ? `整体${style.name.replace(/\s/g, '')}风格，主色 ${style.colors[0]?.color || ''}` : '配色干净专业'
  const who = `${panel.brand.trim() || '企业'}官网（${panel.industry.trim() || '企业服务'}）`
  return [
    {
      title: HERO_TITLE,
      prompt: `网页UI设计，${who}首页首屏，Hero分栏：左侧大标题、一句说明和两个按钮，右侧一张与业务相关的场景图或界面图，背景按行业做出有层次的底，不是纯色，${tone}，顶部有导航栏，高清，无文字乱码`
    },
    {
      title: BANNER_TITLE,
      prompt: `网页UI设计，${who}首页首屏，Banner通栏：整屏一张与业务相关的实景大图，居中两行大标题，左下角一个名称、一行日期和一个白色圆角按钮，右下角一排竖版小卡片且第一张放大，底部一行 01/05 计数和一条细进度线，${tone}，顶部有导航栏，高清，无文字乱码`
    }
  ]
}

function reusable(history: ChatMsg[], title: string): ChatImage | undefined {
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const hit = history[i].images?.find((image) => image.title === title && image.file)
    if (hit) return hit
  }
  return undefined
}

/**
 * 生图挂到消息上。同一标题历史里已经有图就直接复用，不再生；生图失败只记日志，不让整轮对话失败。
 */
export async function attachImageRequests(
  message: ChatMsg,
  requests: { title: string; prompt: string }[],
  history: ChatMsg[] = []
): Promise<void> {
  if (!requests.length) return
  const images = await Promise.all(
    requests.map(async (item): Promise<ChatImage | null> => {
      const old = reusable(history, item.title)
      if (old) return { title: item.title, file: old.file }
      try {
        const generated = await generateChatImage(item.prompt)
        return { title: item.title, file: saveChatImage(generated.bytes, item.title) }
      } catch (error) {
        console.warn('[need] 样图没生成出来', item.title, error instanceof Error ? error.message : error)
        return null
      }
    })
  )
  const done = images.filter((image): image is ChatImage => Boolean(image))
  if (done.length) message.images = done
}

export async function attachChatImages(message: ChatMsg, data: Record<string, unknown> | null, history: ChatMsg[] = []): Promise<void> {
  await attachImageRequests(message, imageRequestsFromData(data), history)
}

/** 该问首屏这一轮：模型交了两张就用它的，没交或不够两张由程序补 */
export async function ensureFirstScreenImages(
  message: ChatMsg,
  data: Record<string, unknown> | null,
  panel: NeedPanelState,
  history: ChatMsg[]
): Promise<void> {
  if (message.images?.length) return
  const submitted = imageRequestsFromData(data)
  const requests = submitted.length >= 2 ? submitted.slice(0, 2) : defaultFirstScreenRequests(panel)
  await attachImageRequests(message, requests, history)
  if (!message.images?.length) {
    message.text = `${message.text.trim()}\n\n样图这会儿没生成出来，你先按上面的文字挑，或者说「再出一次样图」。`.trim()
  }
}

export function hideFirstScreenDesignerTalk(message: ChatMsg): void {
  message.text = stripDesignerAsides(message.text || '')
}
