<script setup lang="ts">
defineOptions({ name: 'BuildView' })
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { BuildPhase, DevMode, DevWork, NeedPanelState, ProtoWork } from '../../../electron/preload/api'
import type { ProtoAiEditPayload } from '@/components/build/proto-edit-types'
import * as buildApi from '@/api/build'
import { openCurrentSite, openSite } from '@/api/sites'
import FlowStepsBar from '@/components/build/FlowStepsBar.vue'
import ChatPane from '@/components/build/ChatPane.vue'
import SiteSwitchDrawer from '@/components/build/SiteSwitchDrawer.vue'
import NeedPanel from '@/components/build/NeedPanel.vue'
import ProtoPanel from '@/components/build/ProtoPanel.vue'
import DevPanel from '@/components/build/DevPanel.vue'
import DeployPanel from '@/components/build/DeployPanel.vue'
import { isStubPrototypeHtml } from '@/utils/protoHtmlValid'

const route = useRoute()
const router = useRouter()
const siteId = ref('')
const phase = ref<BuildPhase>('need')
const devMode = ref<DevMode>('build')
const switchOpen = ref(false)
const needPanel = ref<{ applyState: (panel: NeedPanelState) => void } | null>(null)
const chatPane = ref<{ prefillDraft: (text: string) => void } | null>(null)
const protoHtml = ref('')
const protoHandoff = ref(false)
const protoCoding = ref(false)
const protoWork = ref<ProtoWork | null>(null)
const devBooting = ref(false)
const devDone = ref(false)
const devFile = ref('')
const devNote = ref('')
const protoAnimCaption = computed(() => {
  const writing = protoWork.value?.pages.find((page) => page.state === 'writing')
  return writing ? `正在设计「${writing.name}」` : '正在设计中'
})
let designRun = false
let stopProtoWork: (() => void) | null = null
let stopDevWork: (() => void) | null = null

function onDeveloped(done: boolean) {
  if (devBooting.value) return
  devDone.value = done
}

function onDevWork(work: DevWork) {
  devBooting.value = work.coding
  devNote.value = work.note || ''
  if (work.file) devFile.value = work.file
  if (typeof work.done === 'boolean') devDone.value = work.done
}

function onProtoWork(work: ProtoWork) {
  protoWork.value = work
  protoCoding.value = work.coding
  if (work.page?.name === '首页' && work.page.html && !isStubPrototypeHtml(work.page.html)) {
    protoHtml.value = work.page.html
    protoHandoff.value = false
  }
}

async function confirmNeed() {
  designRun = false
  protoHandoff.value = true
  protoCoding.value = true
  protoWork.value = null
  protoHtml.value = ''
  phase.value = 'proto'
  await setPhase('proto')
  void ensureDesign()
}

async function ensureDesign() {
  if (phase.value !== 'proto' || designRun) return
  designRun = true
  try {
    const res = await window.electronAPI.build.startProto()
    if (res.ok && res.data.html && !isStubPrototypeHtml(res.data.html) && !protoHtml.value) {
      protoHtml.value = res.data.html
    }
  } finally {
    protoHandoff.value = false
    protoCoding.value = false
  }
}

async function loadSavedPrototype() {
  if (phase.value !== 'proto') return
  protoHandoff.value = false
  const saved = await window.electronAPI.build.prototypeHtml()
  if (saved.ok && saved.data && !isStubPrototypeHtml(saved.data)) {
    protoHtml.value = saved.data
  } else {
    protoHtml.value = ''
  }
}

async function syncSite() {
  const requested = String(route.query.site || '')
  const site = requested ? await openSite(requested) : await openCurrentSite()
  if (!site) {
    siteId.value = ''
    return
  }
  const siteChanged = site.id !== siteId.value
  if (siteChanged) {
    designRun = false
    protoHtml.value = ''
    protoHandoff.value = false
    devDone.value = false
  }
  siteId.value = site.id
  phase.value = await buildApi.getPhase()
  if (phase.value === 'dev') devMode.value = await buildApi.getDevMode()
  if (phase.value === 'proto') await loadSavedPrototype()
  else protoHtml.value = ''
  if (requested !== site.id) {
    await router.replace({ path: '/build', query: { site: site.id } })
  }
}

onMounted(() => {
  stopProtoWork = window.electronAPI.build.onProtoWork(onProtoWork)
  stopDevWork = window.electronAPI.build.onDevWork(onDevWork)
  void syncSite()
})

onUnmounted(() => {
  stopProtoWork?.()
  stopDevWork?.()
})

watch(
  () => String(route.query.site || ''),
  (id) => {
    if (id && id !== siteId.value) void syncSite()
  }
)

async function startDevRun(setDevPhase: boolean) {
  devDone.value = false
  devBooting.value = true
  devNote.value = '安装中'
  devFile.value = ''
  if (setDevPhase) {
    phase.value = await buildApi.setPhase('dev')
    devMode.value = await buildApi.getDevMode()
  }
  try {
    await window.electronAPI.build.startDev()
  } finally {
    devBooting.value = false
  }
}

async function confirmProto() {
  await startDevRun(true)
}

async function continueDev() {
  await startDevRun(false)
}

async function setPhase(next: BuildPhase) {
  if (next === 'deploy' && !devDone.value) return
  phase.value = await buildApi.setPhase(next)
  if (phase.value === 'dev') devMode.value = await buildApi.getDevMode()
}

async function pickDevMode(next: DevMode) {
  devMode.value = await buildApi.setDevMode(next)
}

watch(phase, () => {
  if (phase.value !== 'proto') {
    protoHtml.value = ''
    return
  }
  if (protoHandoff.value) return
  void loadSavedPrototype()
})

function onProtoAiEdit(payload: ProtoAiEditPayload) {
  const snippet = payload.html.replace(/\s+/g, ' ').slice(0, 320)
  const text = [
    `请改原型页面「${payload.pageName}」里我选中的这一块（${payload.tag}，#${payload.editId}）。`,
    `当前文字：${payload.text || '（无）'}`,
    snippet ? `结构摘要：${snippet}` : '',
    `我的要求：${payload.userNote}`
  ]
    .filter(Boolean)
    .join('\n')
  chatPane.value?.prefillDraft(text)
}

function onPanel(panel: NeedPanelState) {
  needPanel.value?.applyState(panel)
}

async function pickSite(id: string) {
  switchOpen.value = false
  if (id === siteId.value) return
  await router.replace({ path: '/build', query: { site: id } })
}

</script>

<template>
  <div class="build">
    <header class="build-top" data-tour="build-flow">
      <FlowStepsBar :phase="phase" :pulse="protoHandoff" :deploy-enabled="devDone" @select-phase="setPhase" />
    </header>
    <div v-if="!siteId" class="build-empty">
      <p>还没有站点</p>
      <button type="button" class="btn btn-primary" @click="router.push('/dashboard')">去工作台创建</button>
    </div>
    <div v-else class="build-body" :class="{ 'proto-handoff': protoHandoff }">
      <ChatPane
        v-if="phase !== 'deploy'"
        ref="chatPane"
        :key="`${siteId}-${phase}`"
        :phase="phase"
        :dev-mode="phase === 'dev' ? devMode : undefined"
        :booting="devBooting"
        :designing="protoHandoff"
        :boot-file="devFile"
        :boot-note="devNote"
        :work="protoWork"
        @panel="onPanel"
        @switch-site="switchOpen = true"
        @dev-mode="pickDevMode"
      />
      <div class="right" :class="{ 'proto-enter': protoHandoff }">
        <NeedPanel v-if="phase === 'need'" :key="siteId" ref="needPanel" @confirm="confirmNeed" />
        <ProtoPanel
          v-else-if="phase === 'proto'"
          :key="siteId"
          :html="protoHtml"
          :first-draw="protoHandoff"
          :coding="protoCoding"
          :caption="protoAnimCaption"
          @confirm="confirmProto"
          @ai-edit="onProtoAiEdit"
        />
        <DevPanel
          v-else-if="phase === 'dev'"
          :key="siteId"
          :writing="devBooting"
          :focus-path="devFile"
          :note="devNote"
          :dev-done="devDone"
          @developed="onDeveloped"
          @continue-dev="continueDev"
          @confirm="setPhase('deploy')"
        />
        <DeployPanel v-else :key="siteId" @switch-site="switchOpen = true" />
      </div>
    </div>
    <SiteSwitchDrawer
      :open="switchOpen"
      :current-id="siteId"
      @close="switchOpen = false"
      @pick="pickSite"
    />
  </div>
</template>

<style scoped>
.build{height:100%;display:flex;flex-direction:column;min-height:0;background:#fff;}
.build-top{
  flex:0 0 44px;height:44px;padding:0 138px 0 0;border-bottom:1px solid var(--line);
  background:#fff;display:flex;align-items:center;justify-content:center;
}
.build-empty{
  flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;
  color:var(--sub);
}
.build-empty p{margin:0;font-size:14px;}
.build-body{flex:1;display:flex;min-height:0;}
.build-body.proto-handoff :deep(.chat-col){animation:chat-handoff .5s ease;}
@keyframes chat-handoff{from{opacity:.55;}to{opacity:1;}}
.right{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;background:#FAFBFD;}
.right.proto-enter{animation:right-enter .45s ease;}
@keyframes right-enter{from{opacity:.4;transform:translateX(12px);}to{opacity:1;transform:translateX(0);}}
</style>
