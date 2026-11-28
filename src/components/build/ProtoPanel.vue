<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import CloudflarePreviewDialog from '@/components/build/CloudflarePreviewDialog.vue'
import NeedChangeDialog from '@/components/build/NeedChangeDialog.vue'
import ProtoPhoneSizePicker from '@/components/build/ProtoPhoneSizePicker.vue'
import ProtoPreviewModal from '@/components/build/ProtoPreviewModal.vue'
import { DEFAULT_PHONE_SIZE_ID, getPhoneSize, type PhoneSizeId } from '@/components/build/proto-phone-sizes'
import type { NeedPanelState } from '../../../electron/preload/api'
import ProtoDesigningAnim from '@/components/build/ProtoDesigningAnim.vue'
import LiveStatusText from '@/components/build/LiveStatusText.vue'
import ProtoEmptyState from '@/components/build/ProtoEmptyState.vue'
import ProtoEditInspector from '@/components/build/ProtoEditInspector.vue'
import type { ProtoAiEditPayload, ProtoPickPayload } from '@/components/build/proto-edit-types'
import { buildProtoPreviewDoc } from '@/utils/protoPreviewDoc'
import { applyImageToElement, patchHtmlByEditId, stampEditIds, type ProtoElementPatch } from '@/utils/protoHtmlEdit'
import { hasSiteHeader, isCompletePrototypeHtml, isStubPrototypeHtml } from '@/utils/protoHtmlValid'
import { englishPageFile, markNavCurrent, pageNameForHref } from '@/utils/protoNav'
import { graftSiteHeader, siteHeaderHtml } from '@/utils/protoSiteChrome'

const emit = defineEmits<{ confirm: []; 'ai-edit': [ProtoAiEditPayload] }>()
const props = defineProps<{ html: string; firstDraw?: boolean; coding?: boolean; caption?: string }>()
const pageHtml = ref('')
const savedPages = ref<{ name: string; html: string; file?: string }[]>([])
const viewName = ref('首页')
const viewQuery = ref('')

const emptyPanel = (): NeedPanelState => ({
  brand: '',
  industry: '',
  styleId: '',
  slogan: '',
  audience: '',
  reference: '',
  notes: '',
  columns: [{ name: '首页' }],
  colors: [],
  pages: [],
  protoChanges: '',
  devChanges: '',
  confirmedSpec: null,
  needBaseline: null,
  protoSpec: null,
  devSpec: null,
  wechat: '',
  wechatQr: '',
  wechatMode: '',
  must: [],
  mustNot: []
})

const panel = ref<NeedPanelState>(emptyPanel())
const tabs = computed(() => panel.value.columns.map((item) => item.name.trim()).filter(Boolean))
const tab = ref('首页')
const viewport = ref<'phone' | 'pc'>('pc')
const phoneSizeId = ref<PhoneSizeId>(DEFAULT_PHONE_SIZE_ID)
const expanded = ref(false)
const changeOpen = ref(false)
const modalFullscreen = ref(false)
const modalViewport = ref<'phone' | 'pc'>('pc')
const zoom = ref(100)
const cloudflareDialogOpen = ref(false)
const exportStage = ref<HTMLElement | null>(null)
const editMode = ref(false)
const editFrozenSrcdoc = ref('')
const iframeMountKey = ref(0)
const pick = ref<ProtoPickPayload | null>(null)
const textSaveHint = ref('')
let textSaveTimer = 0
let stopWork: (() => void) | null = null

const MIN_ZOOM = 50
const MAX_ZOOM = 200
const ZOOM_STEP = 10

const phoneSize = computed(() => getPhoneSize(phoneSizeId.value))

const stageStyle = computed(() => {
  const style: Record<string, string | number> = { zoom: zoom.value / 100 }
  if (viewport.value === 'phone') {
    style.width = `${phoneSize.value.width}px`
    style.height = `${phoneSize.value.height}px`
  }
  return style
})

function zoomIn() {
  zoom.value = Math.min(MAX_ZOOM, zoom.value + ZOOM_STEP)
}

function zoomOut() {
  zoom.value = Math.max(MIN_ZOOM, zoom.value - ZOOM_STEP)
}

function resetZoom() {
  zoom.value = 100
}

function openExpand() {
  expanded.value = true
  modalFullscreen.value = false
  modalViewport.value = 'pc'
  zoom.value = 100
  document.body.style.overflow = 'hidden'
}

function closeExpand() {
  expanded.value = false
  modalFullscreen.value = false
  document.body.style.overflow = ''
}

function normalizePublishDoc(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (/^<!doctype html>/i.test(trimmed)) {
    return trimmed.replace(/^<!doctype html>/i, '<!doctype html>')
  }
  if (/^<html[\s>]/i.test(trimmed)) return `<!doctype html>\n${trimmed}`
  return trimmed
}

async function readPrototypeForPublish(): Promise<string> {
  if (pageHtml.value && !isStubPrototypeHtml(pageHtml.value)) return pageHtml.value
  const saved = await window.electronAPI.build.prototypeHtml()
  if (saved.ok && saved.data && !isStubPrototypeHtml(saved.data)) return saved.data
  return ''
}

/** 发布用：当前预览是 iframe 里的整页 HTML，不再从已废弃的 ProtoSiteFrame 快照。 */
function assertPublishContent(doc: string): void {
  const brand = panel.value.brand.trim()
  if (!brand) return
  if (doc.includes(brand)) return
  if (doc.includes('柏态云') && doc.includes('让企业上云更简单')) {
    throw new Error(
      '将要发布的是旧版演示页（柏态云），不是当前站点原型。请确认右侧预览已是本站点后再发布。'
    )
  }
  throw new Error(`发布内容与当前站点品牌「${brand}」不一致，请确认右侧预览后再发布。`)
}

async function buildPrototypeHtml(): Promise<string> {
  const raw = await readPrototypeForPublish()
  const doc = normalizePublishDoc(raw)
  if (!doc) throw new Error('还没有可发布的原型页面，请先完成原型设计')
  assertPublishContent(doc)
  return doc
}

function onKeydown(ev: KeyboardEvent) {
  if (!expanded.value) return
  if (ev.key === 'Escape') closeExpand()
  if (ev.key === '+' || ev.key === '=') zoomIn()
  if (ev.key === '-') zoomOut()
  if (ev.key === '0') resetZoom()
}

watch(
  () => props.html,
  (value) => {
    const next = value && !isStubPrototypeHtml(value) ? value : ''
    if (!pageHtml.value || viewName.value === '首页') pageHtml.value = next
  },
  { immediate: true }
)

const displayHtml = computed(() => {
  const raw = pageHtml.value
  if (!raw) return raw
  if (editMode.value) return raw
  if (hasSiteHeader(raw)) return raw
  const header = savedPages.value.map((page) => siteHeaderHtml(page.html)).find(Boolean) || ''
  const name = savedPages.value.find((page) => page.html === raw)?.name || ''
  return graftSiteHeader(raw, header, name)
})

const previewBody = ref('')
const previewUrl = ref('')
let previewSeq = 0
watch([displayHtml, viewQuery], ([html, query]) => {
  const seq = ++previewSeq
  previewUrl.value = ''
  if (!html || isStubPrototypeHtml(html) || !isCompletePrototypeHtml(html)) {
    previewBody.value = ''
    return
  }
  void window.electronAPI.build.previewDocument(html).then(async (res) => {
    if (seq !== previewSeq) return
    const doc = res.ok && res.data ? buildProtoPreviewDoc(res.data, query) : ''
    previewBody.value = doc
    if (!doc) {
      previewUrl.value = ''
      return
    }
    const published = await window.electronAPI.build.publishPreview(doc)
    if (seq !== previewSeq) return
    previewUrl.value = published.ok && published.data ? published.data : ''
  })
})

const previewReady = computed(
  () => Boolean(displayHtml.value) && isCompletePrototypeHtml(displayHtml.value) && !isStubPrototypeHtml(displayHtml.value)
)
const iframeSrcdoc = computed(() => {
  if (!previewReady.value || !previewBody.value) return ''
  let doc = buildProtoPreviewDoc(previewBody.value, viewQuery.value, true)
  let origin = ''
  try {
    origin = previewUrl.value ? new URL(previewUrl.value).origin : ''
  } catch {
    origin = ''
  }
  if (!origin) return doc
  return doc.replace(/(href|src)=(["'])\/a\//gi, `$1=$2${origin}/a/`).replace(/url\(\s*(['"]?)\/a\//gi, `url($1${origin}/a/`)
})
const previewSrcdoc = computed(() =>
  editMode.value && editFrozenSrcdoc.value ? editFrozenSrcdoc.value : iframeSrcdoc.value
)

function onPreviewNav(event: MessageEvent) {
  const data = event.data as { source?: string; href?: string } | null
  if (!data || data.source !== 'jz-proto' || !data.href) return
  if (editMode.value) return
  const name = pageNameForHref(data.href, savedPages.value)
  const page = savedPages.value.find((item) => item.name === name)
  if (!page?.html || isStubPrototypeHtml(page.html)) return
  viewQuery.value = data.href.match(/\?[^#]*/)?.[0] || ''
  viewName.value = page.name
  pageHtml.value = page.html
  pick.value = null
}

function onPreviewPick(event: MessageEvent) {
  const data = event.data as (ProtoPickPayload & { source?: string }) | null
  if (!data || data.source !== 'jz-proto-pick' || !data.editId) return
  pick.value = {
    editId: data.editId,
    tag: data.tag,
    text: data.text,
    html: data.html,
    imgSrc: data.imgSrc,
    isText: data.isText,
    hasImg: data.hasImg
  }
}

function postToPreviewFrames(payload: Record<string, unknown>) {
  document.querySelectorAll('iframe.proto-frame').forEach((node) => {
    if (node instanceof HTMLIFrameElement) node.contentWindow?.postMessage(payload, '*')
  })
}

function syncEditModeToFrames() {
  postToPreviewFrames({ source: 'jz-proto-shell', editMode: editMode.value })
}

function paintPreviewImage(editId: string, url: string) {
  document.querySelectorAll('iframe.proto-frame').forEach((node) => {
    if (!(node instanceof HTMLIFrameElement) || !node.contentDocument) return
    const el = node.contentDocument.querySelector(`[data-jz-edit-id="${CSS.escape(editId)}"]`)
    if (!el) return
    applyImageToElement(el, url)
  })
}

function scheduleSyncEditModeToFrames() {
  syncEditModeToFrames()
  window.setTimeout(syncEditModeToFrames, 0)
  window.setTimeout(syncEditModeToFrames, 100)
}

function renderCurrentPage(): void {
  editFrozenSrcdoc.value = ''
  const row = savedPages.value.find((item) => item.name === viewName.value)
  if (row?.html) pageHtml.value = row.html
  iframeMountKey.value += 1
}

function toggleEditMode() {
  if (!previewReady.value) return
  const on = !editMode.value
  editMode.value = on
  if (on) {
    const stamped = stampEditIds(pageHtml.value)
    if (stamped !== pageHtml.value) pageHtml.value = stamped
    editFrozenSrcdoc.value = iframeSrcdoc.value
    nextTick(() => scheduleSyncEditModeToFrames())
  } else {
    pick.value = null
    renderCurrentPage()
    nextTick(() => syncEditModeToFrames())
  }
}

function closeEditMode() {
  editMode.value = false
  pick.value = null
  renderCurrentPage()
  nextTick(() => syncEditModeToFrames())
}

function clipChangeText(value: string, max = 40): string {
  const t = value.replace(/\s+/g, ' ').trim()
  if (!t) return '（空）'
  return t.length > max ? `${t.slice(0, max)}…` : t
}

function protoEditChangeLine(editId: string, prev: string, next: string): string | undefined {
  const a = prev.replace(/\s+/g, ' ').trim()
  const b = next.replace(/\s+/g, ' ').trim()
  if (a === b) return undefined
  return `已改动 预览「${viewName.value}」#${editId} 文案：${clipChangeText(a)} → ${clipChangeText(b)}`
}

async function persistPageHtml(html: string, refreshIframe = true, changeLine?: string) {
  const stamped = stampEditIds(html)
  const index = savedPages.value.findIndex((item) => item.name === viewName.value)
  if (index >= 0) savedPages.value[index] = { ...savedPages.value[index], name: viewName.value, html: stamped }
  else savedPages.value.push({ name: viewName.value, html: stamped })
  const res = await window.electronAPI.build.savePrototypePage({
    name: viewName.value,
    html: stamped,
    changeLine
  })
  if (res.ok) panel.value = { ...panel.value, protoChanges: res.data.panel.protoChanges }
  pageHtml.value = stamped
  if (refreshIframe && !editMode.value) iframeMountKey.value += 1
}

async function applyElementPatch(patch: ProtoElementPatch, syncLive = true) {
  if (!pick.value) return
  const editId = pick.value.editId
  const base = stampEditIds(pageHtml.value)
  const next = patchHtmlByEditId(base, editId, patch)
  if (patch.kind === 'img') paintPreviewImage(editId, patch.value)
  if (next === base && patch.kind === 'text') return
  const prevText = pick.value.text?.trim() || ''
  const changeLine =
    patch.kind === 'text'
      ? protoEditChangeLine(editId, prevText, patch.value)
      : patch.kind === 'img'
        ? `已改动 预览「${viewName.value}」#${editId} 换了图片`
        : undefined
  if (patch.kind === 'img') textSaveHint.value = '正在保存…'
  await persistPageHtml(next, false, changeLine)
  if (patch.kind === 'text') {
    pick.value = { ...pick.value, text: patch.value.replace(/\s+/g, ' ').trim().slice(0, 240) }
    textSaveHint.value = changeLine ? '已保存，并记入需求变动' : '已自动保存'
    window.clearTimeout(textSaveTimer)
    textSaveTimer = window.setTimeout(() => {
      textSaveHint.value = ''
    }, 2000)
  } else if (patch.kind === 'img') {
    textSaveHint.value = '已保存，并记入需求变动'
    window.clearTimeout(textSaveTimer)
    textSaveTimer = window.setTimeout(() => {
      textSaveHint.value = ''
    }, 4000)
  }
  if (syncLive && patch.kind !== 'img') {
    postToPreviewFrames({
      source: 'jz-proto-shell',
      livePatch: { ...patch, editId }
    })
  }
}

async function saveTextByEditId(editId: string, value: string, previous?: string) {
  const base = stampEditIds(pageHtml.value)
  const next = patchHtmlByEditId(base, editId, { kind: 'text', value })
  const prevText =
    previous ??
    (pick.value?.editId === editId ? pick.value.text?.trim() || '' : '')
  const changeLine = protoEditChangeLine(editId, prevText, value)
  if (next === base) {
    if (changeLine) {
      textSaveHint.value = '未能写入页面（请关闭编辑再开一次）'
      window.clearTimeout(textSaveTimer)
      textSaveTimer = window.setTimeout(() => {
        textSaveHint.value = ''
      }, 3000)
    }
    return
  }
  await persistPageHtml(next, false, changeLine)
  if (pick.value?.editId === editId) {
    pick.value = {
      ...pick.value,
      text: value.replace(/\s+/g, ' ').trim().slice(0, 240)
    }
  }
  textSaveHint.value = changeLine ? '已保存，并记入需求变动' : '已自动保存'
  window.clearTimeout(textSaveTimer)
  textSaveTimer = window.setTimeout(() => {
    textSaveHint.value = ''
  }, 2000)
}

function onPreviewTextSave(event: MessageEvent) {
  const data = event.data as { source?: string; editId?: string; value?: string; previous?: string } | null
  if (!data || data.source !== 'jz-proto-text' || !data.editId) return
  void saveTextByEditId(data.editId, String(data.value ?? ''), String(data.previous ?? ''))
}

function onAiEdit(note: string) {
  if (!pick.value) return
  emit('ai-edit', {
    ...pick.value,
    pageName: viewName.value,
    userNote: note
  })
}

function onPreviewEditReady(event: MessageEvent) {
  const data = event.data as { source?: string } | null
  if (!data || data.source !== 'jz-proto-edit-ready') return
  if (editMode.value) scheduleSyncEditModeToFrames()
}

function onPreviewHint(event: MessageEvent) {
  const data = event.data as { source?: string; text?: string } | null
  if (!data || data.source !== 'jz-proto-hint' || !data.text) return
  textSaveHint.value = String(data.text)
  window.clearTimeout(textSaveTimer)
  textSaveTimer = window.setTimeout(() => {
    textSaveHint.value = ''
  }, 2500)
}

function onPreviewMessage(event: MessageEvent) {
  onPreviewHint(event)
  onPreviewNav(event)
  onPreviewPick(event)
  onPreviewTextSave(event)
  onPreviewEditReady(event)
}

function onPreviewFrameLoad(event: Event) {
  const frame = event.target
  if (!(frame instanceof HTMLIFrameElement)) return
  if ((frame.getAttribute('src') || '').startsWith('http://127.0.0.1:')) return
  const doc = previewSrcdoc.value
  if (!doc) return
  let escaped = false
  try {
    escaped = Boolean(frame.contentDocument?.querySelector('.install-splash, .app-root'))
  } catch {
    escaped = true
  }
  if (escaped && frame.dataset.jzRestored !== '1') {
    frame.dataset.jzRestored = '1'
    frame.srcdoc = ''
    frame.srcdoc = doc
    return
  }
  if (editMode.value) scheduleSyncEditModeToFrames()
}

async function openChange() {
  const res = await window.electronAPI.build.panel()
  if (res.ok) panel.value = { ...panel.value, ...res.data }
  changeOpen.value = true
}

onMounted(async () => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('message', onPreviewMessage)
  stopWork = window.electronAPI.build.onProtoWork((work) => {
    const page = work.page
    if (!page?.html || isStubPrototypeHtml(page.html)) return
    const index = savedPages.value.findIndex((item) => item.name === page.name)
    if (index >= 0) savedPages.value[index] = { ...savedPages.value[index], ...page }
    else savedPages.value.push(page)
    if (viewName.value === page.name) {
      pick.value = null
      renderCurrentPage()
    }
  })
  const pages = await window.electronAPI.build.prototypePages()
  if (pages.ok) savedPages.value = pages.data
  const res = await window.electronAPI.build.panel()
  if (res.ok && res.data.columns.length) {
    panel.value = res.data
    if (!tabs.value.includes(tab.value)) tab.value = tabs.value[0] || '首页'
  }
})
watch(viewName, () => {
  pick.value = null
  editFrozenSrcdoc.value = ''
  iframeMountKey.value += 1
})

watch(iframeSrcdoc, () => {
  if (!editMode.value) return
  if (editFrozenSrcdoc.value) return
  nextTick(() => syncEditModeToFrames())
})
onUnmounted(() => {
  stopWork?.()
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('message', onPreviewMessage)
  document.body.style.overflow = ''
})
</script>

<template>
  <div class="proto">
    <div class="frame" :class="viewport">
      <div class="preview-chrome">
        <div class="preview-chrome-top">
          <span class="preview-chrome-label">预览页面</span>
          <div class="preview-viewport" role="tablist" aria-label="预览设备">
            <button type="button" role="tab" :class="{ on: viewport === 'phone' }" @click="viewport = 'phone'">手机</button>
            <button type="button" role="tab" :class="{ on: viewport === 'pc' }" @click="viewport = 'pc'">PC</button>
          </div>
          <div class="preview-toolbar" role="toolbar" aria-label="预览工具">
            <button type="button" title="缩小" :disabled="zoom <= MIN_ZOOM" @click="zoomOut">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M8 11h6"/></svg>
            </button>
            <button type="button" class="zoom-pct" title="重置缩放" @click="resetZoom">{{ zoom }}%</button>
            <button type="button" title="放大" :disabled="zoom >= MAX_ZOOM" @click="zoomIn">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M11 8v6M8 11h6"/></svg>
            </button>
            <i class="sep" aria-hidden="true" />
            <button
              type="button"
              class="edit-toggle"
              :class="{ on: editMode }"
              title="编辑模式：点选元素改文字/图片"
              :disabled="!previewReady"
              @click="toggleEditMode"
            >
              编辑
            </button>
            <i class="sep" aria-hidden="true" />
            <button type="button" title="放大预览" @click="openExpand">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 3H5a2 2 0 00-2 2v3M16 3h3a2 2 0 012 2v3M8 21H5a2 2 0 01-2-2v-3M16 21h3a2 2 0 002-2v-3"/></svg>
            </button>
          </div>
        </div>
        <ProtoPhoneSizePicker v-if="viewport === 'phone'" v-model="phoneSizeId" />
      </div>

      <div class="preview-row">
        <div class="stage-wrap" :class="viewport === 'phone' ? 'thin-scroll-dark' : ''">
          <div ref="exportStage" class="stage" :style="stageStyle">
            <iframe
              v-if="editMode && previewSrcdoc"
              :key="'edit-' + viewName + ':' + iframeMountKey"
              class="proto-frame"
              sandbox="allow-scripts allow-same-origin allow-forms"
              :srcdoc="previewSrcdoc"
              title="原型"
              @load="onPreviewFrameLoad"
            />
            <iframe
              v-else-if="previewUrl"
              :key="previewUrl"
              class="proto-frame"
              sandbox="allow-scripts allow-forms"
              :src="previewUrl"
              title="原型"
            />
            <ProtoDesigningAnim v-else-if="firstDraw" :caption="caption" />
            <ProtoDesigningAnim v-else-if="previewReady" caption="正在打开预览" />
            <ProtoEmptyState v-else />
            <div v-if="previewReady && coding" class="coding-mask">
              <p><LiveStatusText text="UI设计师正在与程序员沟通" /></p>
            </div>
          </div>
        </div>
        <ProtoEditInspector
          v-if="editMode"
          :open="editMode"
          :page-name="viewName"
          :pick="pick"
          :save-hint="textSaveHint"
          @close="closeEditMode"
          @apply="applyElementPatch"
          @ai-edit="onAiEdit"
        />
      </div>
    </div>

    <div class="proto-bar">
      <span class="bar-hint">手机可切换多种屏幕尺寸；PC 铺满预览区</span>
      <div class="bar-actions">
        <button type="button" class="btn btn-default" @click="openChange">需求变动</button>
        <button type="button" class="btn btn-default preview-publish" @click="cloudflareDialogOpen = true">
          发布客户预览
        </button>
        <button type="button" class="btn btn-primary confirm" @click="emit('confirm')">确认原型，AI 开始开发</button>
      </div>
    </div>

    <NeedChangeDialog
      :open="changeOpen"
      side="proto"
      :before="panel.needBaseline"
      :after="panel.protoSpec"
      :change-log="panel.protoChanges"
      @close="changeOpen = false"
    />

    <CloudflarePreviewDialog
      :open="cloudflareDialogOpen"
      :build-html="buildPrototypeHtml"
      @close="cloudflareDialogOpen = false"
    />

    <ProtoPreviewModal
      :open="expanded"
      :title="tab"
      v-model:modal-viewport="modalViewport"
      v-model:modal-fullscreen="modalFullscreen"
      v-model:phone-size-id="phoneSizeId"
      :zoom="zoom"
      :min-zoom="MIN_ZOOM"
      :max-zoom="MAX_ZOOM"
      @close="closeExpand"
      @zoom-in="zoomIn"
      @zoom-out="zoomOut"
      @reset-zoom="resetZoom"
    >
      <iframe
        v-if="editMode && previewSrcdoc"
        :key="'modal-edit-' + viewName + ':' + iframeMountKey"
        class="proto-frame"
        sandbox="allow-scripts allow-same-origin allow-forms"
        :srcdoc="previewSrcdoc"
        title="原型"
        @load="onPreviewFrameLoad"
      />
      <iframe
        v-else-if="previewUrl"
        :key="'modal-' + previewUrl"
        class="proto-frame"
        sandbox="allow-scripts allow-forms"
        :src="previewUrl"
        title="原型"
      />
      <ProtoDesigningAnim v-else-if="firstDraw" :caption="caption" />
      <ProtoDesigningAnim v-else-if="previewReady" caption="正在打开预览" />
      <ProtoEmptyState v-else />
    </ProtoPreviewModal>
  </div>
</template>

<style scoped>
.proto{
  height:100%;min-height:0;display:flex;flex-direction:column;
  padding:10px 12px 0;background:#FAFBFD;
}
.frame{
  position:relative;flex:1;min-height:0;border-radius:10px;
  border:1px solid var(--line);overflow:hidden;background:#1a1f27;
  display:flex;flex-direction:column;
}
.preview-chrome{
  display:flex;flex-direction:column;gap:6px;flex-shrink:0;
  padding:8px 10px 6px;border-bottom:1px solid rgba(255,255,255,.08);
  background:rgba(22,27,34,.72);
}
.preview-chrome-top{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;}
.preview-chrome-label{font-size:11px;font-weight:600;color:#7a8799;flex-shrink:0;letter-spacing:.02em;margin-right:auto;}
.preview-viewport{
  display:inline-flex;border:1px solid rgba(255,255,255,.12);border-radius:8px;overflow:hidden;flex-shrink:0;
}
.preview-viewport button{
  border:0;background:transparent;color:#a8b4c6;padding:4px 12px;font-size:11px;cursor:pointer;font-family:inherit;
}
.preview-viewport button.on{background:var(--brand);color:#fff;font-weight:600;}
.preview-toolbar{
  flex-shrink:0;display:flex;align-items:center;gap:2px;padding:2px 3px;
  border-radius:8px;border:1px solid rgba(255,255,255,.1);background:rgba(28,33,43,.85);
}
.preview-toolbar button{
  width:26px;height:26px;border:0;border-radius:6px;background:transparent;color:#e8eef7;
  display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0;
}
.preview-toolbar button svg{width:14px;height:14px;}
.preview-toolbar button:hover{background:rgba(255,255,255,.1);}
.preview-toolbar button:disabled{opacity:.35;cursor:default;}
.preview-toolbar .zoom-pct{
  width:auto;min-width:36px;padding:0 6px;font-size:11px;color:#a8b4c6;font-variant-numeric:tabular-nums;
}
.preview-toolbar .sep{width:1px;height:14px;margin:0 3px;background:rgba(255,255,255,.16);}
.preview-toolbar .edit-toggle{
  width:auto;height:26px;padding:0 10px;font-size:11px;border-radius:6px;
  border:0;background:transparent;color:#a8b4c6;cursor:pointer;font-family:inherit;
}
.preview-toolbar .edit-toggle.on{background:#1747FF;color:#fff;font-weight:600;}
.preview-row{flex:1;min-height:0;display:flex;min-width:0;}
.tabs-scroll{width:100%;min-width:0;overflow-x:auto;overflow-y:hidden;}
.tabs{display:inline-flex;flex-wrap:nowrap;align-items:center;gap:6px;padding:1px 2px 3px;}
.tabs button{
  flex-shrink:0;border:1px solid rgba(255,255,255,.12);border-radius:999px;
  background:transparent;color:#a8b4c6;padding:4px 12px;font-size:12px;line-height:1.35;
  white-space:nowrap;cursor:pointer;font-family:inherit;
}
.tabs button:hover:not(.on){color:#c8d4e4;border-color:rgba(255,255,255,.2);}
.tabs button.on{color:#fff;font-weight:600;border-color:var(--brand);background:var(--brand);}
.stage-wrap{flex:1;min-height:0;background:#1a1f27;position:relative;}
.coding-mask{
  position:absolute;inset:0;z-index:2;
  background:rgba(255,255,255,.45);
  display:flex;align-items:center;justify-content:center;
}
.coding-mask p{
  margin:0;padding:10px 16px;border-radius:999px;
  background:rgba(20,32,51,.78);color:#fff;font-size:13px;
}
.frame.pc .stage-wrap{overflow:hidden;padding:0;}
.frame.phone .stage-wrap{
  overflow:auto;display:flex;justify-content:center;padding:12px;
}
.frame.pc .stage{
  position:relative;width:100%;height:100%;background:#fff;overflow:hidden;
}
.frame.phone .stage{
  position:relative;max-width:100%;max-height:100%;
  border-radius:16px;overflow:hidden;background:#fff;
  box-shadow:0 8px 28px rgba(0,0,0,.35);flex-shrink:0;
}
.proto-frame{width:100%;height:100%;border:0;background:#fff;display:block;}
.stage-wrap :deep(.design-anim){height:100%;min-height:280px;}
.proto-empty{
  margin:0;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;
  color:#98a2b3;font-size:14px;
}
.proto-empty p{margin:0;}
.empty-art{width:120px;height:90px;}
.proto-bar{
  flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:10px 2px 12px;border-top:1px solid var(--line);background:#FAFBFD;
}
.bar-hint{font-size:12px;color:var(--muted);}
.bar-actions{display:flex;align-items:center;gap:8px;}
.preview-publish{padding:9px 14px;border-radius:10px;}
.confirm{padding:9px 18px;font-weight:600;border-radius:10px;}
</style>
