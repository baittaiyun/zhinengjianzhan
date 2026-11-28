<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { BuildPhase, ChatMsg, ChatPalette, ChatSwatch, DevMode, ModelSlotId, NeedPanelState, ProtoImageWork, ProtoWork } from '../../../electron/preload/api'
import BrandMark from '@/components/brand/BrandMark.vue'
import defaultAvatar from '@/assets/default-avatar.png'
import { useSessionStore } from '@/stores/session'
import avatarNeed from '@/assets/roles/need.png'
import avatarDesign from '@/assets/roles/design.png'
import avatarCode from '@/assets/roles/code.png'
import { enrichPaletteTitles, promisesPaletteBlocks } from '@/utils/paletteTitles'
import { currentSite, touchSite } from '@/api/sites'
import SaveDraftDialog from '@/components/build/SaveDraftDialog.vue'
import ProtoDesigningAnim from '@/components/build/ProtoDesigningAnim.vue'
import LiveStatusText from '@/components/build/LiveStatusText.vue'
import DevModeBar from '@/components/build/DevModeBar.vue'

const props = defineProps<{
  phase: BuildPhase
  designing?: boolean
  work?: ProtoWork | null
  devMode?: DevMode
  booting?: boolean
  bootFile?: string
  bootNote?: string
}>()
const emit = defineEmits<{ panel: [NeedPanelState]; switchSite: []; devMode: [DevMode] }>()

const pageHeadline = computed(() => {
  const pages = props.work?.pages || []
  const step = props.work?.step || ''
  const writing = pages.find((page) => page.state === 'writing')
  const shown = pages.filter((page) => page.state === 'shown').length
  if (step === '整站设计稿') return '正在做整站设计稿'
  if (writing) return `正在写「${writing.name}」${step ? `· ${step}` : ''}`
  if (pages.length && shown === pages.length) return `${shown} 页都已显示`
  return shown ? `已显示 ${shown}/${pages.length}` : '准备中'
})

const imageHeadline = computed(() => {
  const images = props.work?.images || []
  const drawing = images.find((image) => image.state === 'drawing')
  if (drawing) return `正在给「${drawing.page}」配图 ${drawing.done}/${drawing.total}`
  if (images.length && images.every((image) => image.state === 'done')) return '已完成'
  if (images.some((image) => image.state !== 'wait')) return '进行中'
  return '还没开始'
})

function imageLine(image: ProtoImageWork): string {
  if (image.state === 'wait') return '还没开始'
  if (image.state === 'drawing') return `正在画，已完成 ${image.done}/${image.total}`
  return image.total ? `${image.done}/${image.total}` : '已完成'
}
const session = useSessionStore()
const draftSaved = ref(false)
const draftOpen = ref(false)
const draftName = ref('')
const draftFromBrand = ref(false)
let savedTimer = 0

const userAvatar = computed(() => session.user?.avatar || defaultAvatar)

const laterDeploy: ChatMsg[] = [
  { role: 'ai', text: '上线阶段还没接上模型。先把需求和原型测完。' }
]

const messages = ref<ChatMsg[]>([])
const draft = ref('')
const pendingFiles = ref<{ name: string; data: string }[]>([])
const fileInput = ref<HTMLInputElement | null>(null)
const draggingFile = ref(false)
const dropNote = ref('')
const pendingQr = ref<{ name: string; data: string } | null>(null)
const QR_WORD = /二维码|微信/
const LOGO_WORD = /logo|标志|商标/i
let dragDepth = 0
const sending = ref(false)
const online = ref(false)
const scroller = ref<HTMLElement | null>(null)
const composer = ref<HTMLTextAreaElement | null>(null)
const typing = ref<{ index: number; phase: 'think' | 'answer'; count: number } | null>(null)
const thinkOpen = ref<Record<number, boolean>>({})
let typeTimer = 0
let protoKickoffStarted = false

const handoffCaption = computed(() => {
  if (props.phase === 'dev') return props.bootNote || '开发中'
  return pageHeadline.value
})

const pageBusy = computed(() => (props.work?.pages || []).some((page) => page.state === 'writing'))
const imageBusy = computed(() => (props.work?.images || []).some((image) => image.state === 'drawing'))

const waitText = computed(() => {
  if (props.phase === 'proto') return '原型师正在回'
  if (props.phase === 'dev') return '程序员正在回'
  return '正在想，出样图时要多等一会儿'
})

const phaseName: Record<BuildPhase, string> = {
  need: '需求',
  proto: '原型',
  dev: '开发',
  deploy: '上线'
}

const statusLabel = computed(() => `${phaseName[props.phase]}AI${online.value ? '在线' : '不在线'}`)

const roleAvatar = computed(() => {
  if (props.phase === 'need') return avatarNeed
  if (props.phase === 'proto') return avatarDesign
  if (props.phase === 'dev') return avatarCode
  return ''
})

function slotFor(phase: BuildPhase): ModelSlotId | null {
  if (phase === 'need') return 'need'
  if (phase === 'proto') return 'design'
  if (phase === 'dev') return 'code'
  return null
}

async function refreshOnline() {
  const slot = slotFor(props.phase)
  if (!slot) {
    online.value = false
    return
  }
  const res = await window.electronAPI.model.list()
  online.value = res.data.some((item) => item.id === slot && item.hasKey)
}

async function scrollDown() {
  await nextTick()
  const el = scroller.value
  if (el) el.scrollTop = el.scrollHeight
}

function stopType() {
  if (typeTimer) window.clearInterval(typeTimer)
  typeTimer = 0
  typing.value = null
}

function scrollThink() {
  const box = scroller.value?.querySelector('.think.live')
  if (box) box.scrollTop = box.scrollHeight
  void scrollDown()
}

function playType(index: number) {
  stopType()
  const msg = messages.value[index]
  if (!msg) return
  const think = plain(msg.think || '')
  const answer = msg.text || ''
  if (!think && !answer) return
  typing.value = { index, phase: think ? 'think' : 'answer', count: 0 }
  typeTimer = window.setInterval(() => {
    const cur = typing.value
    if (!cur || cur.index !== index) return stopType()
    const full = cur.phase === 'think' ? think : answer
    const step = cur.phase === 'think' ? 2 : 1
    const next = Math.min(full.length, cur.count + step)
    if (next >= full.length && cur.phase === 'think' && answer) {
      typing.value = { index, phase: 'answer', count: 0 }
      scrollThink()
      return
    }
    if (next >= full.length) {
      stopType()
      void scrollDown()
      return
    }
    typing.value = { index, phase: cur.phase, count: next }
    if (cur.phase === 'think' || next % 8 === 0) scrollThink()
  }, 16)
}

function visibleThink(m: ChatMsg, i: number): string {
  const full = plain(m.think || '')
  if (!full) return ''
  const cur = typing.value
  if (!cur || cur.index !== i || cur.phase === 'answer') return full
  return full.slice(0, cur.count)
}

function visibleText(m: ChatMsg, i: number): string {
  const cur = typing.value
  if (cur?.index === i && cur.phase === 'think') return ''
  if (cur?.index === i) return m.text.slice(0, cur.count)
  return m.text
}

function showExtras(i: number): boolean {
  return typing.value?.index !== i
}

function displayPalettes(m: ChatMsg) {
  if (!m.palettes?.length) return []
  return enrichPaletteTitles(m.palettes, m.text || '')
}

async function saveSwatch(message: ChatMsg, palette: ChatPalette, swatch: ChatSwatch) {
  if (props.phase !== 'need' && props.phase !== 'proto') return
  if (!message.id || !palette.id) return
  const saved = await window.electronAPI.build.updatePalette({
    phase: props.phase,
    messageId: message.id,
    paletteId: palette.id,
    label: swatch.label,
    color: swatch.color
  })
  if (saved.ok) emit('panel', saved.data)
}

function paletteMissing(m: ChatMsg): boolean {
  if (m.role !== 'ai' || m.palettes?.length || m.paletteSettled) return false
  return promisesPaletteBlocks(m.text || '')
}

function thinkingNow(i: number): boolean {
  return typing.value?.index === i && typing.value.phase === 'think'
}

function thinkShown(i: number): boolean {
  return thinkingNow(i) || thinkOpen.value[i] === true
}

function toggleThink(i: number) {
  if (thinkingNow(i)) return
  thinkOpen.value = { ...thinkOpen.value, [i]: !thinkOpen.value[i] }
}

let stopChatPush: (() => void) | null = null
onMounted(() => {
  stopChatPush = window.electronAPI.build.onChatPush((payload) => {
    if (payload.phase !== props.phase) return
    if (payload.message.id && messages.value.some((m) => m.id === payload.message.id)) return
    messages.value = [...messages.value, payload.message]
    void scrollDown()
    playType(messages.value.length - 1)
  })
})

onBeforeUnmount(() => {
  stopChatPush?.()
  stopType()
  if (savedTimer) window.clearTimeout(savedTimer)
})

async function load() {
  if (protoKickoffStarted && sending.value) return
  stopType()
  thinkOpen.value = {}
  await refreshOnline()
  if (protoKickoffStarted && sending.value) return
  if (props.phase === 'deploy') {
    messages.value = laterDeploy.map((item) => ({ ...item }))
    return
  }
  const res = await window.electronAPI.build.messages(props.phase)
  if (protoKickoffStarted && sending.value) return
  messages.value = res.data
  await scrollDown()
}

watch(() => props.phase, () => { void load() }, { immediate: true })
watch(
  () => props.booting,
  (now, prev) => {
    if (!prev || now) return
    void load().then(() => {
      const last = messages.value.length - 1
      if (last >= 0 && messages.value[last]?.role === 'ai') playType(last)
    })
  }
)
type ReplyBlock = { kind: 'p'; text: string } | { kind: 'items'; items: string[] }

function plain(raw: string): string {
  return raw
    .replace(/<\/?｜｜[^>]+>/g, '')
    .replace(/<\/?\|[^|>]+\|>/g, '')
    .replace(/invoke\s+name="[^"]*"\s*/gi, '')
    .replace(/<seed:tool_call[\s\S]*$/i, '')
    .replace(/<\/?seed:[^>]*>/gi, '')
    .replace(/\*\*/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .trim()
}

function finishSentence(line: string): string {
  const text = line.trim()
  if (!text) return ''
  return /[。！？：:]$/.test(text) ? text : `${text}。`
}

function listItem(line: string): string {
  return line.match(/^(?:\d+[.、]|[-*])\s+(.+)$/)?.[1]?.trim() || ''
}

function splitTrailingQuestion(text: string): { body: string; question: string } {
  const matched = text.match(/^([\s\S]*?)(这样行不行[？?].*|哪[一]?页[^？?]*[？?]|您看[^？?]*[？?]|可以吗[？?])$/)
  if (!matched) return { body: text, question: '' }
  return { body: matched[1].trim(), question: matched[2].trim() }
}

function splitPageParagraph(body: string): string[] | null {
  const start = body.search(/(?:^|[。！？]\s*)(?:首页|关于我们|业务|案例|新闻|联系我们)/)
  if (start < 0) return null
  const intro = body.slice(0, start).trim()
  const tail = body.slice(start).replace(/^[。！？\s]+/, '')
  if (!tail.includes('；')) {
    if (intro && tail) return [finishSentence(intro), finishSentence(tail)]
    return null
  }
  const items = tail
    .split('；')
    .map((line) => finishSentence(line.replace(/^，/, '')))
    .filter(Boolean)
  if (items.length < 2) return null
  if (!items.some((line) => /做成|单页|列表页|宣传页|详情页/.test(line))) return null
  return intro ? [finishSentence(intro), ...items] : items
}

function partToBlocks(part: string, finalize: boolean): ReplyBlock[] {
  const lines = part.split('\n').map((line) => line.trim()).filter(Boolean)
  if (!lines.length) return []
  if (!lines.some((line) => listItem(line))) {
    const text = lines.join('\n')
    if (!finalize) return [{ kind: 'p', text }]
    const { body, question } = splitTrailingQuestion(text)
    const pageLines = splitPageParagraph(body)
    if (pageLines) {
      const blocks: ReplyBlock[] = pageLines.map((line) => ({ kind: 'p', text: line }))
      if (question) blocks.push({ kind: 'p', text: question })
      return blocks
    }
    if (question && body) return [{ kind: 'p', text: body }, { kind: 'p', text: question }]
    return [{ kind: 'p', text }]
  }

  const blocks: ReplyBlock[] = []
  let items: string[] = []
  const flush = () => {
    if (!items.length) return
    blocks.push({ kind: 'items', items })
    items = []
  }
  for (const line of lines) {
    const item = listItem(line)
    if (item) {
      items.push(finishSentence(item))
      continue
    }
    flush()
    blocks.push({ kind: 'p', text: finishSentence(line) })
  }
  flush()
  return blocks
}

function replyBlocks(raw: string, finalize = true): ReplyBlock[] {
  const text = plain(raw)
  if (!text) return []
  return text.split(/\n{2,}/).flatMap((part) => partToBlocks(part, finalize))
}

async function openDraft() {
  const [panelRes, site] = await Promise.all([
    window.electronAPI.build.panel(),
    currentSite()
  ])
  const brand = panelRes.data.brand.trim()
  const saved = site?.name && site.name !== '未命名站点' ? site.name : ''
  draftName.value = saved || brand
  draftFromBrand.value = Boolean(brand) && (!saved || saved === brand)
  draftOpen.value = true
}

async function confirmDraft(name: string) {
  try {
    const panelRes = await window.electronAPI.build.panel()
    const panel = panelRes.data
    if (name && !panel.brand.trim()) {
      const next = { ...panel, brand: name }
      await window.electronAPI.build.savePanel(next)
      emit('panel', next)
    }
    await touchSite({ name })
    draftOpen.value = false
    draftSaved.value = true
    if (savedTimer) window.clearTimeout(savedTimer)
    savedTimer = window.setTimeout(() => {
      draftSaved.value = false
      savedTimer = 0
    }, 1600)
  } catch {
    draftSaved.value = false
  }
}

function pickFiles() {
  fileInput.value?.click()
}

function readPicked(list: FileList | File[] | null) {
  if (!list?.length) return
  const next = [...pendingFiles.value]
  const jobs = Array.from(list).map(
    (file) =>
      new Promise<void>((resolve) => {
        const reader = new FileReader()
        reader.onload = () => {
          const raw = String(reader.result || '')
          const data = raw.includes(',') ? raw.split(',')[1] : ''
          if (data) next.push({ name: file.name, data })
          resolve()
        }
        reader.onerror = () => resolve()
        reader.readAsDataURL(file)
      })
  )
  void Promise.all(jobs).then(() => {
    pendingFiles.value = next
  })
}

function isQrImage(file: File): boolean {
  return /^image\/(png|jpeg)$/.test(file.type) || /\.(png|jpe?g)$/i.test(file.name)
}

function takeImage(file: File) {
  const reader = new FileReader()
  reader.onload = () => {
    const data = String(reader.result || '')
    if (QR_WORD.test(draft.value)) void saveQr(data)
    else if (LOGO_WORD.test(draft.value)) void saveLogo(data)
    else pendingQr.value = { name: file.name, data }
  }
  reader.readAsDataURL(file)
}

async function saveQr(data: string) {
  pendingQr.value = null
  const res = await window.electronAPI.build.saveWechatQr(data, true)
  if (!res.ok) {
    messages.value.push({ role: 'ai', text: res.message || '二维码没存上，请再试一次。' })
  } else {
    emit('panel', res.data.panel)
    if (res.data.messages) messages.value = res.data.messages
  }
  await scrollDown()
}

async function saveLogo(data: string) {
  pendingQr.value = null
  const res = await window.electronAPI.build.saveLogo(data, true)
  if (!res.ok) {
    messages.value.push({ role: 'ai', text: res.message || 'Logo 没存上，请再试一次。' })
  } else {
    emit('panel', res.data.panel)
    if (res.data.messages) messages.value = res.data.messages
  }
  await scrollDown()
}

function notQr() {
  pendingQr.value = null
  dropNote.value = '需求对话里的图片只用来收 Logo 和微信二维码，别的图片请用文字跟 AI 说'
}

function onPicked(list: FileList | null) {
  const picked = Array.from(list || [])
  const image = picked.find(isQrImage)
  if (image) takeImage(image)
  const docs = picked.filter((file) => !isQrImage(file))
  if (docs.length) readPicked(docs)
}

function onPaste(event: ClipboardEvent) {
  if (props.phase !== 'need') return
  const item = Array.from(event.clipboardData?.items || []).find((row) => row.kind === 'file' && row.type.startsWith('image/'))
  const file = item?.getAsFile()
  if (!file) return
  event.preventDefault()
  takeImage(file)
}

function fileAllowed(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() || ''
  return ext === 'md' || ext === 'markdown' || ext === 'txt' || ext === 'docx' || ext === 'pdf'
}

function dragHasFiles(event: DragEvent): boolean {
  return props.phase === 'need' && !sending.value && Boolean(event.dataTransfer?.types.includes('Files'))
}

function onDragEnter(event: DragEvent) {
  if (!dragHasFiles(event)) return
  event.preventDefault()
  dragDepth += 1
  draggingFile.value = true
}

function onDragOver(event: DragEvent) {
  if (!dragHasFiles(event)) return
  event.preventDefault()
}

function onDragLeave() {
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) draggingFile.value = false
}

function onDrop(event: DragEvent) {
  dragDepth = 0
  draggingFile.value = false
  if (props.phase !== 'need' || sending.value) return
  event.preventDefault()
  const all = Array.from(event.dataTransfer?.files || [])
  const image = all.find(isQrImage)
  if (image) takeImage(image)
  const dropped = all.filter((file) => !isQrImage(file))
  const ok = dropped.filter((file) => fileAllowed(file.name))
  if (ok.length) readPicked(ok)
  if (dropped.some((file) => !fileAllowed(file.name))) {
    dropNote.value = dropped.some((file) => file.name.toLowerCase().endsWith('.doc') && !file.name.toLowerCase().endsWith('.docx'))
      ? '旧版 Word 请另存为 .docx 再拖进来'
      : '只接收 Markdown、Word（.docx）、PDF 和微信二维码图片'
  } else {
    dropNote.value = ''
  }
}

function removePending(index: number) {
  pendingFiles.value = pendingFiles.value.filter((_, i) => i !== index)
}

function fitComposer() {
  const el = composer.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 140)}px`
}

watch(draft, () => nextTick(fitComposer))

async function send() {
  const text = draft.value.trim()
  const files = pendingFiles.value
  if (pendingQr.value && props.phase === 'need') {
    const data = pendingQr.value.data
    if (QR_WORD.test(text)) await saveQr(data)
    else if (LOGO_WORD.test(text)) await saveLogo(data)
    // 「这是 logo」这种只为说明图片的话，存完就算，不再发给模型
    if (!pendingQr.value && text.length <= 12) {
      draft.value = ''
      return
    }
  }
  if ((!text && !files.length) || sending.value || props.booting) return
  if (props.phase === 'deploy') {
    messages.value.push({ role: 'user', text })
    draft.value = ''
    messages.value.push({ role: 'ai', text: '这一阶段还没接模型。' })
    return
  }
  const attached = files.map((file) => ({ name: file.name, data: file.data }))
  draft.value = ''
  pendingFiles.value = []
  sending.value = true
  messages.value.push({
    role: 'user',
    text: text || '请根据我附上的文件整理需求。',
    files: attached.map((file) => ({ name: file.name }))
  })
  await scrollDown()
  try {
    const res = await window.electronAPI.build.chat({ phase: props.phase, text, files: attached })
    if (!res.ok) {
      messages.value.pop()
      draft.value = text
      pendingFiles.value = attached
      messages.value.push({ role: 'ai', text: res.message || '发送失败，请重试。' })
    } else {
      messages.value.push(res.data.message)
      emit('panel', res.data.panel)
      playType(messages.value.length - 1)
    }
  } catch (error) {
    messages.value.pop()
    draft.value = text
    pendingFiles.value = attached
    const detail = error instanceof Error ? error.message : ''
    messages.value.push({ role: 'ai', text: detail || '网络或模型无响应，请稍后再发一次。' })
  } finally {
    sending.value = false
    await scrollDown()
  }
}

function prefillDraft(text: string) {
  draft.value = text
  nextTick(() => composer.value?.focus())
}

defineExpose({ prefillDraft })
</script>

<template>
  <div
    class="chat-col"
    :class="{ 'drop-on': draggingFile }"
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <div class="chat-head">
      <span class="ai-live head-status" :class="{ off: !online }">
        <img v-if="roleAvatar" class="head-av" :src="roleAvatar" alt="" />
        <span class="pulse" />{{ statusLabel }}
      </span>
      <div class="head-actions">
        <button type="button" class="head-btn" :class="{ ok: draftSaved }" @click="openDraft">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3.2 2.4h7.2L12.8 4.8v8.8H3.2V2.4z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
            <path d="M5.2 2.6v3.2h5.2V2.6M5.2 13.4v-3.4h5.6v3.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
          </svg>
          {{ draftSaved ? '已保存' : '存草稿' }}
        </button>
        <button type="button" class="head-btn switch" @click="emit('switchSite')">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 5.2h8.2M8.8 2.6 11.6 5.2 8.8 7.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M13 10.8H4.8M7.2 8.2 4.4 10.8 7.2 13.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          切站点
        </button>
      </div>
    </div>
    <div ref="scroller" class="chat chat-scroll thin-scroll">
      <div v-if="phase === 'proto' && work" class="work-cards">
        <article class="work-card">
          <h3>原型 <LiveStatusText v-if="pageBusy" :text="pageHeadline" /><span v-else>{{ pageHeadline }}</span></h3>
          <ol>
            <li v-for="page in work.pages" :key="page.name">
              <i :class="page.state" />
              <span>{{ page.name }} · {{ page.state === 'shown' ? '已显示' : page.state === 'writing' ? `正在${work.step || '写'}` : page.state === 'stale' ? '旧版·等重画' : '还没开始' }}</span>
            </li>
          </ol>
        </article>
        <article v-if="work.images.length" class="work-card">
          <h3>配图 <LiveStatusText v-if="imageBusy" :text="imageHeadline" /><span v-else>{{ imageHeadline }}</span></h3>
          <ol>
            <li v-for="image in work.images" :key="image.page">
              <i :class="image.state === 'done' ? 'shown' : image.state === 'drawing' ? 'writing' : 'wait'" />
              <span>{{ image.page }} · {{ imageLine(image) }}</span>
            </li>
          </ol>
        </article>
      </div>
      <div v-else-if="!messages.length && ((phase === 'proto' && designing) || (phase === 'dev' && booting))" class="empty handoff">
        <ProtoDesigningAnim compact :caption="handoffCaption" />
      </div>
      <p v-else-if="!messages.length && phase === 'need'" class="empty">从这里开始说你要做的网站。行业、栏目、颜色都可以直接说。Markdown、Word、PDF 也可以拖进来。</p>
      <div v-if="draggingFile" class="drop-mask">松开即可附上</div>
      <div v-for="(m, i) in messages" :key="i" class="msg" :class="m.role">
        <div class="m-av" :class="{ 'm-av-logo': m.role === 'ai', 'm-av-user': m.role === 'user' }">
          <img v-if="m.role === 'ai' && roleAvatar" class="role-av" :src="roleAvatar" alt="" />
          <BrandMark v-else-if="m.role === 'ai'" :size="22" />
          <img v-else class="role-av" :src="userAvatar" alt="" />
        </div>
        <div class="m-body">
          <div v-if="m.role === 'ai' && m.think" class="think-wrap">
            <button type="button" class="think-toggle" @click="toggleThink(i)">
              思考
              <svg class="think-arrow" :class="{ open: thinkShown(i) }" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M4.2 2.2 8 6 4.2 9.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            <div v-if="thinkShown(i)" class="think thin-scroll" :class="{ live: thinkingNow(i) }">
              {{ visibleThink(m, i) }}<span v-if="thinkingNow(i)" class="caret" />
            </div>
          </div>
          <ul v-if="m.files?.length" class="file-chips">
            <li v-for="file in m.files" :key="file.name">{{ file.name }}</li>
          </ul>
          <div v-if="visibleText(m, i)" class="m-text">
            <template v-for="(block, bi) in replyBlocks(visibleText(m, i), typing?.index !== i)" :key="bi">
              <p v-if="block.kind === 'p'">{{ block.text }}</p>
              <ol v-else>
                <li v-for="(item, ii) in block.items" :key="ii">{{ item }}</li>
              </ol>
            </template>
            <span v-if="typing?.index === i && typing.phase === 'answer'" class="caret" />
          </div>
          <p v-else-if="typing?.index === i && typing.phase === 'answer'" class="m-text"><span class="caret" /></p>
          <p v-if="showExtras(i) && paletteMissing(m)" class="palette-miss">这一轮色块没出来，请再说「重新出配色」。</p>
          <div v-if="showExtras(i) && m.images?.length" class="chat-images">
            <figure v-for="(img, ii) in m.images" :key="ii" class="chat-image">
              <p class="palette-title">{{ img.title }}</p>
              <img v-if="img.src" :src="img.src" :alt="img.title" />
            </figure>
          </div>
          <div v-if="showExtras(i) && m.palettes?.length" class="palettes">
            <div v-for="(set, si) in displayPalettes(m)" :key="si" class="palette">
              <p class="palette-title">{{ set.title }}</p>
              <div class="swatches" :class="{ single: set.colors.length === 1 }">
                <label v-for="sw in set.colors" :key="sw.label" class="swatch">
                  <input
                    v-model="sw.color"
                    class="swatch-input"
                    type="color"
                    :aria-label="set.title + sw.label"
                    @change="saveSwatch(m, set, sw)"
                  />
                  <span>{{ sw.label }}</span>
                </label>
              </div>
            </div>
          </div>
          <div v-if="showExtras(i) && m.columns" class="col-confirm">
            <p class="palette-title">{{ m.columns.title }}</p>
            <ol>
              <li v-for="name in m.columns.items" :key="name">{{ name }}</li>
            </ol>
          </div>
        </div>
      </div>
      <div v-if="sending || (booting && messages.length)" class="msg ai">
        <div class="m-av m-av-logo">
          <img v-if="roleAvatar" class="role-av" :src="roleAvatar" alt="" />
          <BrandMark v-else :size="22" />
        </div>
        <div class="m-body">
          <p class="wait">{{ waitText }}<span class="dots"><i /><i /><i /></span></p>
        </div>
      </div>
    </div>
    <div class="chat-input">
      <input
        ref="fileInput"
        class="file-pick"
        type="file"
        accept=".md,.markdown,.txt,.docx,.pdf,.png,.jpg,.jpeg,image/png,image/jpeg,text/markdown,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        multiple
        @change="onPicked(($event.target as HTMLInputElement).files); ($event.target as HTMLInputElement).value = ''"
      />
      <p v-if="dropNote" class="drop-note">{{ dropNote }}</p>
      <div v-if="pendingQr" class="qr-ask">
        <img :src="pendingQr.data" alt="" />
        <span>这张图存成什么？</span>
        <button type="button" class="qr-yes" @click="saveLogo(pendingQr.data)">Logo</button>
        <button type="button" class="qr-yes" @click="saveQr(pendingQr.data)">微信二维码</button>
        <button type="button" class="qr-no" @click="notQr">都不是</button>
      </div>
      <div v-if="pendingFiles.length" class="pending-files">
        <button v-for="(file, fi) in pendingFiles" :key="file.name + fi" type="button" class="file-chip" @click="removePending(fi)">
          {{ file.name }}
        </button>
      </div>
      <div class="chat-row">
        <DevModeBar v-if="phase === 'dev' && devMode" :mode="devMode" @pick="emit('devMode', $event)" />
        <button v-if="phase === 'need'" type="button" class="file-btn" :disabled="sending" title="附上 Markdown、Word、PDF，或 Logo / 微信二维码图片" aria-label="附上文件" @click="pickFiles">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4.2 1.8h5.1L12.2 4.7v9.5H4.2V1.8z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
            <path d="M9.2 1.9v2.9h2.9" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
            <path d="M6.1 8.2h4.2M6.1 10.6h4.2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
          </svg>
        </button>
        <textarea
          ref="composer"
          v-model="draft"
          class="input composer"
          rows="1"
          placeholder="和 AI 说你的想法…"
          :disabled="sending || booting"
          @keydown.enter.exact.prevent="send"
          @paste="onPaste"
        />
        <button type="button" class="btn btn-primary send" :disabled="sending || booting" @click="send">{{ sending || booting ? '发送中' : '发送' }}</button>
      </div>
    </div>
    <SaveDraftDialog
      :open="draftOpen"
      :name="draftName"
      :from-brand="draftFromBrand"
      @close="draftOpen = false"
      @confirm="confirmDraft"
    />
  </div>
</template>

<style scoped>
.chat-col{
  width:360px;flex:0 0 360px;border-right:1px solid var(--line);
  display:flex;flex-direction:column;min-height:0;background:#fff;position:relative;
}
.chat-col.drop-on{outline:2px solid #1747FF;outline-offset:-2px;}
.drop-mask{
  position:absolute;inset:40px 0 0;z-index:3;display:flex;align-items:center;justify-content:center;
  background:rgba(23,71,255,.08);color:#1747FF;font-size:14px;font-weight:700;pointer-events:none;
}
.qr-ask{display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid #DBE3FF;border-radius:8px;background:#F5F7FF;font-size:12px;}
.qr-ask img{width:36px;height:36px;object-fit:contain;border-radius:4px;background:#fff;}
.qr-ask span{flex:1;}
.qr-ask button{border:0;border-radius:6px;padding:4px 8px;font-size:12px;cursor:pointer;}
.qr-yes{background:#1747FF;color:#fff;}
.qr-no{background:#fff;color:#475569;}
.drop-note{margin:0;font-size:12px;line-height:1.4;color:#B45309;}
.chat-head{
  height:40px;display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:0 10px 0 12px;border-bottom:1px solid var(--line2);
  background:#FCFCFD;
}
.head-actions{display:flex;align-items:center;gap:6px;flex:0 0 auto;}
.head-btn{
  height:26px;padding:0 8px;border:1px solid var(--line);border-radius:8px;
  display:inline-flex;align-items:center;gap:4px;
  background:#fff;font-size:11px;font-weight:600;line-height:1;color:var(--text);
  cursor:pointer;white-space:nowrap;font-family:inherit;
}
.head-btn svg{width:12px;height:12px;flex:0 0 12px;}
.head-btn:hover{border-color:#C5D4F0;background:#F5F8FE;color:var(--brand-deep);}
.head-btn.switch{
  background:var(--brand-soft);border-color:var(--brand-border);color:var(--brand-deep);
}
.head-btn.switch:hover{background:#DCE8FC;border-color:#B9CFF8;}
.head-btn.ok{color:var(--ok);border-color:#BBF7D0;background:var(--ok-soft);}
.head-btn.ok:hover{color:var(--ok);border-color:#86EFAC;background:#DCFCE7;}
.head-status{height:26px;padding:0 8px;font-size:11px;font-weight:600;gap:5px;box-sizing:border-box;}
.head-status.off{background:#F4F5F7;border-color:var(--line);color:var(--muted);}
.head-status.off .pulse{background:#B0B6C0;animation:none;}
.head-av,.role-av{object-fit:cover;object-position:center 14%;}
.head-av{width:18px;height:18px;border-radius:50%;}
.role-av{width:100%;height:100%;border-radius:50%;}
.msg.ai .m-av.m-av-logo{padding:0;}
.msg.user .m-av.m-av-user{padding:0;overflow:hidden;background:#fff;}
.chat-scroll{flex:1;padding:18px 16px;overflow:auto;}
.empty{margin:8px 4px;font-size:13px;line-height:1.6;color:var(--muted);}
.empty.handoff{margin:24px 8px;display:flex;justify-content:center;}
.work-cards{display:grid;gap:10px;margin:0 0 12px;}
.work-card{background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px;}
.work-card h3{margin:0 0 8px;font-size:13px;display:flex;justify-content:space-between;gap:8px;}
.work-card h3 span{font-weight:500;color:var(--primary,#1747FF);}
.work-card h3 :deep(.live-line){font-weight:500;color:var(--primary,#1747FF);}
.work-card ol{margin:0;padding:0;list-style:none;display:grid;gap:6px;}
.work-card li{display:flex;gap:8px;align-items:flex-start;font-size:13px;line-height:1.45;}
.work-card i{width:8px;height:8px;border-radius:50%;margin-top:5px;flex:none;background:#c5ceda;}
.work-card i.writing{background:#1747FF;box-shadow:0 0 0 3px rgba(23,71,255,.15);}
.work-card i.shown{background:#1f9d55;}
.chat-input{
  padding:12px 14px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:8px;background:#FCFCFD;
}
.chat-row{display:flex;gap:8px;align-items:flex-end;}
.chat-input .input{flex:1;min-width:0;}
.composer{
  display:block;resize:none;overflow:auto;line-height:1.45;
  min-height:36px;max-height:140px;white-space:pre-wrap;word-break:break-word;
}
.send{flex:0 0 auto;padding:8px 16px;height:36px;}
.file-pick{display:none;}
.file-btn{
  flex:0 0 auto;width:36px;height:36px;padding:0;border:1px solid var(--line);border-radius:8px;background:#fff;
  color:var(--text);cursor:pointer;display:flex;align-items:center;justify-content:center;
}
.file-btn svg{width:16px;height:16px;display:block;}
.file-btn:disabled{opacity:.5;cursor:default;}
.pending-files,.file-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none;}
.file-chip,.file-chips li{
  max-width:100%;padding:4px 8px;border-radius:8px;background:#F4F5F7;border:1px solid var(--line);
  font-size:12px;line-height:1.4;color:var(--text);
}
.file-chip{cursor:pointer;}
.file-chips{margin-bottom:8px;}
.think-wrap{margin:0 0 8px;}
.think-toggle{
  display:inline-flex;align-items:center;gap:4px;padding:0;border:none;background:transparent;
  font:inherit;font-size:11px;font-weight:600;line-height:1.2;color:#8B93A0;cursor:pointer;
}
.think-arrow{width:10px;height:10px;flex:0 0 10px;transition:transform .15s ease;}
.think-arrow.open{transform:rotate(90deg);}
.think{
  margin:6px 0 0;padding:8px 10px;border-radius:8px;background:#fff;color:#6B7280;
  font-size:12px;line-height:1.55;max-height:140px;overflow:auto;white-space:pre-wrap;
}
.wait{margin:0;display:flex;align-items:center;gap:6px;color:var(--muted);}
.dots{display:inline-flex;gap:3px;height:12px;align-items:flex-end;}
.dots i{
  width:4px;height:4px;border-radius:50%;background:currentColor;
  animation:dot 1s infinite ease-in-out;
}
.dots i:nth-child(2){animation-delay:.15s;}
.dots i:nth-child(3){animation-delay:.3s;}
@keyframes dot{
  0%,80%,100%{transform:translateY(0);opacity:.35;}
  40%{transform:translateY(-4px);opacity:1;}
}
.caret{
  display:inline-block;width:2px;height:1em;margin-left:2px;background:currentColor;
  vertical-align:-2px;animation:blink 1s steps(1) infinite;
}
@keyframes blink{50%{opacity:0;}}
.m-text{margin:0;line-height:1.65;font-size:13px;}
.msg.ai .m-text,.msg.ai .m-text p{color:var(--text);}
.msg.user .m-text,.msg.user .m-text p{color:var(--brand-fg);}
.m-text p{margin:0 0 10px;white-space:pre-wrap;}
.m-text p + p{margin-top:2px;}
.m-text p:last-child,.m-text ol:last-child{margin-bottom:0;}
.m-text ol{margin:0;padding-left:1.15em;display:flex;flex-direction:column;gap:6px;}
.palette-miss{margin:8px 0 0;font-size:12px;line-height:1.45;color:#B45309;}
.chat-images{display:flex;flex-direction:column;gap:12px;margin-top:12px;}
.chat-image{margin:0;}
.chat-image img{
  display:block;width:100%;height:auto;border-radius:10px;
  border:1px solid var(--line);background:#F4F5F7;
}
.palettes{display:flex;flex-direction:column;gap:16px;margin-top:12px;}
.palette{display:flex;flex-direction:column;align-items:stretch;gap:6px;}
.palette-title{margin:0;font-size:12px;font-weight:700;line-height:1.4;color:var(--text);}
.swatches{display:flex;gap:8px;}
.swatches.single .swatch{flex:0 0 88px;}
.swatch{flex:1;min-width:0;display:flex;flex-direction:column;align-items:stretch;gap:4px;}
.swatch-input{
  display:block;width:100%;height:36px;padding:0;border:1px solid rgba(15,23,42,.08);
  border-radius:8px;background:transparent;cursor:pointer;
}
.swatch-input::-webkit-color-swatch-wrapper{padding:0;}
.swatch-input::-webkit-color-swatch{border:none;border-radius:7px;}
.swatch span{font-size:11px;line-height:1.2;text-align:center;color:var(--muted);}
.col-confirm{margin-top:10px;}
.col-confirm ol{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px;}
.col-confirm li{
  margin:0;padding:7px 10px;border-radius:8px;background:#fff;border:1px solid var(--line);
  font-size:13px;line-height:1.4;color:var(--text);
}
</style>
