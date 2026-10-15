<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { TourStepDef } from '@/config/app-tour'

const props = defineProps<{
  steps: TourStepDef[]
  modelValue: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  complete: []
  skip: []
}>()

const router = useRouter()
const route = useRoute()
const index = ref(0)
const busy = ref(false)
const showUi = ref(false)
const popoverStyle = ref<Record<string, string>>({})
const spotlightStyle = ref<Record<string, string>>({})
const arrowStyle = ref<Record<string, string>>({})

let resizeObs: ResizeObserver | null = null
let layoutTimer = 0

const step = computed(() => props.steps[index.value])
const isLast = computed(() => index.value >= props.steps.length - 1)
const progress = computed(() => `${index.value + 1} / ${props.steps.length}`)

function findTarget(id: string): HTMLElement | null {
  return document.querySelector(`[data-tour="${id}"]`)
}

function minSizeFor(target: string): { w: number; h: number } {
  if (target === 'sites-main') return { w: 200, h: 180 }
  if (target === 'models-panel' || target === 'preview-panel') return { w: 200, h: 120 }
  return { w: 40, h: 24 }
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(Math.max(n, min), max)
}

function layout() {
  const current = step.value
  if (!current || !props.modelValue) return

  const targetEl = findTarget(current.target)
  const anchorEl = findTarget(current.anchor ?? current.target)
  if (!targetEl || !anchorEl) return

  const pad = 8
  const r = targetEl.getBoundingClientRect()
  const a = anchorEl.getBoundingClientRect()
  if (r.width < 8 || r.height < 8) return

  spotlightStyle.value = {
    top: `${Math.max(0, r.top - pad)}px`,
    left: `${Math.max(0, r.left - pad)}px`,
    width: `${r.width + pad * 2}px`,
    height: `${r.height + pad * 2}px`,
    borderRadius: `${Math.min(14, r.height / 3 + 6)}px`
  }

  const gap = current.gap ?? 14
  const offsetY = current.offsetY ?? 0
  const popW = 300
  const popH = 168
  const ax = a.left + a.width / 2
  const ay = a.top + a.height / 2
  let top = 0
  let left = 0
  let arrowTop = '28px'
  let arrowLeft = '142px'

  if (current.placement === 'right') {
    top = ay - popH / 2
    left = a.right + gap
  } else if (current.placement === 'bottom') {
    top = a.bottom + gap
    left = ax - popW / 2
  } else if (current.placement === 'left') {
    top = ay - popH / 2
    left = a.left - popW - gap
  } else {
    top = a.top - popH - gap
    left = ax - popW / 2
  }

  top += offsetY

  const vw = window.innerWidth
  const vh = window.innerHeight
  top = clamp(top, 12, vh - popH - 12)
  left = clamp(left, 12, vw - popW - 12)

  if (current.placement === 'right') {
    arrowTop = `${clamp(ay - top - 6, 16, popH - 28)}px`
    arrowLeft = '-6px'
  } else if (current.placement === 'bottom') {
    arrowTop = '-6px'
    arrowLeft = `${clamp(ax - left - 6, 16, popW - 28)}px`
  } else if (current.placement === 'left') {
    arrowTop = `${clamp(ay - top - 6, 16, popH - 28)}px`
    arrowLeft = `${popW - 6}px`
  } else {
    arrowTop = `${popH - 6}px`
    arrowLeft = `${clamp(ax - left - 6, 16, popW - 28)}px`
  }

  popoverStyle.value = { top: `${top}px`, left: `${left}px`, width: `${popW}px` }
  arrowStyle.value = { top: arrowTop, left: arrowLeft }
}

function scheduleLayout() {
  window.clearTimeout(layoutTimer)
  layoutTimer = window.setTimeout(() => {
    requestAnimationFrame(layout)
  }, 32)
}

function observeTargets(...elements: (HTMLElement | null)[]) {
  resizeObs?.disconnect()
  const list = elements.filter(Boolean) as HTMLElement[]
  if (!list.length) return
  resizeObs = new ResizeObserver(() => scheduleLayout())
  for (const el of list) resizeObs.observe(el)
}

async function waitForTargetReady(id: string): Promise<HTMLElement | null> {
  const { w, h } = minSizeFor(id)
  for (let i = 0; i < 50; i += 1) {
    const el = findTarget(id)
    if (el) {
      const r = el.getBoundingClientRect()
      if (r.width >= w && r.height >= h) return el
    }
    await new Promise((r) => window.setTimeout(r, 60))
  }
  return findTarget(id)
}

async function showStep(stepIndex: number) {
  const current = props.steps[stepIndex]
  if (!current) return

  busy.value = true
  showUi.value = false

  if (route.path !== current.route) {
    await router.push(current.route)
  }

  await nextTick()
  const el = await waitForTargetReady(current.target)
  if (!el) {
    busy.value = false
    return
  }

  const anchorId = current.anchor ?? current.target
  if (anchorId !== current.target) {
    await waitForTargetReady(anchorId)
  }

  const anchorEl = findTarget(anchorId) ?? el
  anchorEl.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' })
  await new Promise((r) => window.setTimeout(r, 120))
  observeTargets(el, anchorEl)
  layout()
  await new Promise((r) => window.setTimeout(r, 40))
  layout()
  showUi.value = true
  busy.value = false
}

function next() {
  if (busy.value) return
  if (isLast.value) finish()
  else index.value += 1
}

function finish() {
  showUi.value = false
  resizeObs?.disconnect()
  emit('update:modelValue', false)
  emit('complete')
}

function skip() {
  showUi.value = false
  resizeObs?.disconnect()
  emit('update:modelValue', false)
  emit('skip')
}

function onKey(e: KeyboardEvent) {
  if (!props.modelValue || busy.value) return
  if (e.key === 'Escape') skip()
  if (e.key === 'Enter') next()
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      index.value = 0
      void showStep(0)
    } else {
      resizeObs?.disconnect()
      showUi.value = false
    }
  }
)

watch(index, (i) => {
  if (props.modelValue) void showStep(i)
})

onMounted(() => {
  window.addEventListener('resize', scheduleLayout)
  window.addEventListener('scroll', scheduleLayout, true)
  window.addEventListener('keydown', onKey)
  if (props.modelValue) void showStep(index.value)
})

onUnmounted(() => {
  window.clearTimeout(layoutTimer)
  resizeObs?.disconnect()
  window.removeEventListener('resize', scheduleLayout)
  window.removeEventListener('scroll', scheduleLayout, true)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="modelValue && step" class="tour-root" role="dialog" aria-modal="true">
      <div class="tour-spotlight" :class="{ visible: showUi }" :style="spotlightStyle" />
      <div class="tour-popover" :class="{ visible: showUi }" :style="popoverStyle">
        <span class="tour-arrow" :style="arrowStyle" />
        <span class="tour-progress">{{ progress }}</span>
        <h4>{{ step.title }}</h4>
        <p>{{ step.body }}</p>
        <div class="tour-actions">
          <button type="button" class="link" :disabled="busy" @click="skip">跳过</button>
          <button type="button" class="btn btn-primary btn-sm" :disabled="busy" @click="next">
            {{ busy ? '加载中…' : isLast ? '知道了' : '下一步' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.tour-root{position:fixed;inset:0;z-index:10050;pointer-events:none;}
.tour-spotlight{
  position:fixed;pointer-events:none;z-index:10051;opacity:0;
  box-shadow:0 0 0 9999px rgba(15,23,42,.55);
  transition:opacity .22s ease,top .28s ease,left .28s ease,width .28s ease,height .28s ease,border-radius .28s ease;
}
.tour-spotlight.visible{opacity:1;}
.tour-popover{
  position:fixed;z-index:10052;pointer-events:auto;opacity:0;transform:translateY(6px);
  background:#fff;border-radius:12px;padding:16px 16px 14px;
  box-shadow:0 16px 48px rgba(15,23,42,.22);border:1px solid var(--line);
  transition:opacity .22s ease,transform .28s ease,top .28s ease,left .28s ease;
}
.tour-popover.visible{opacity:1;transform:translateY(0);}
.tour-arrow{
  position:absolute;width:12px;height:12px;background:#fff;
  border-left:1px solid var(--line);border-top:1px solid var(--line);
  transform:rotate(45deg);
}
.tour-progress{display:block;font-size:11px;color:var(--muted);margin-bottom:6px;}
.tour-popover h4{font-size:15px;font-weight:700;margin-bottom:6px;}
.tour-popover p{font-size:13px;color:var(--sub);line-height:1.65;margin-bottom:14px;}
.tour-actions{display:flex;align-items:center;justify-content:space-between;gap:10px;}
.tour-actions .link{
  border:none;background:none;padding:0;font-size:12px;color:var(--muted);
  cursor:pointer;font-family:inherit;font-weight:600;
}
.tour-actions .link:hover:not(:disabled){color:var(--text);}
.tour-actions .link:disabled,.tour-actions .btn:disabled{opacity:.55;cursor:not-allowed;}
</style>
