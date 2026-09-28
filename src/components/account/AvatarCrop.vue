<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps<{ src: string }>()
const emit = defineEmits<{ confirm: [url: string]; cancel: [] }>()

const STAGE = 320
const OUT = 512

const imgEl = ref<HTMLImageElement | null>(null)
const ready = ref(false)
const failed = ref(false)
const zoom = ref(1)
const offset = ref({ x: 0, y: 0 })
const base = ref(1)
const natural = ref({ w: 1, h: 1 })
const dragging = ref(false)

let startX = 0
let startY = 0
let originX = 0
let originY = 0

const frame = computed(() => {
  const scale = base.value * zoom.value
  return {
    width: `${natural.value.w * scale}px`,
    height: `${natural.value.h * scale}px`,
    left: `${offset.value.x}px`,
    top: `${offset.value.y}px`
  }
})

function clamp(x: number, y: number, scale: number) {
  const minX = STAGE - natural.value.w * scale
  const minY = STAGE - natural.value.h * scale
  return {
    x: Math.min(0, Math.max(minX, x)),
    y: Math.min(0, Math.max(minY, y))
  }
}

function setZoom(next: number) {
  const scale0 = base.value * zoom.value
  const scale1 = base.value * next
  const cx = STAGE / 2
  const cy = STAGE / 2
  const ix = (cx - offset.value.x) / scale0
  const iy = (cy - offset.value.y) / scale0
  zoom.value = next
  offset.value = clamp(cx - ix * scale1, cy - iy * scale1, scale1)
}

function onLoad() {
  const img = imgEl.value
  if (!img) return
  natural.value = { w: img.naturalWidth, h: img.naturalHeight }
  base.value = Math.max(STAGE / img.naturalWidth, STAGE / img.naturalHeight)
  zoom.value = 1
  const scale = base.value
  offset.value = clamp((STAGE - natural.value.w * scale) / 2, (STAGE - natural.value.h * scale) / 2, scale)
  ready.value = true
}

function onPointerDown(event: PointerEvent) {
  if (!ready.value) return
  dragging.value = true
  const el = event.currentTarget as HTMLElement
  el.setPointerCapture(event.pointerId)
  startX = event.clientX
  startY = event.clientY
  originX = offset.value.x
  originY = offset.value.y
}

function onPointerMove(event: PointerEvent) {
  if (!dragging.value) return
  const scale = base.value * zoom.value
  offset.value = clamp(originX + event.clientX - startX, originY + event.clientY - startY, scale)
}

function onPointerUp() {
  dragging.value = false
}

function onWheel(event: WheelEvent) {
  setZoom(Math.min(4, Math.max(1, zoom.value + (event.deltaY < 0 ? 0.12 : -0.12))))
}

function onSlider(event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(value)) return
  setZoom(value)
}

function confirmCrop() {
  const img = imgEl.value
  if (!img || !ready.value) return
  const scale = base.value * zoom.value
  const canvas = document.createElement('canvas')
  canvas.width = OUT
  canvas.height = OUT
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, OUT, OUT)
  ctx.drawImage(img, -offset.value.x / scale, -offset.value.y / scale, STAGE / scale, STAGE / scale, 0, 0, OUT, OUT)
  emit('confirm', canvas.toDataURL('image/jpeg', 0.86))
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('cancel')
}

onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="crop-mask" @mousedown.self="emit('cancel')">
    <div class="crop-card" role="dialog" aria-labelledby="avatar-crop-title">
      <h4 id="avatar-crop-title">裁剪头像</h4>
      <p class="crop-note">拖动选位置，滑块放大。圆圈里的会留下，原图再大也只存这一小块。</p>
      <div
        class="stage"
        :class="{ grabbing: dragging }"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @wheel.prevent="onWheel"
      >
        <img ref="imgEl" :src="props.src" alt="" draggable="false" :style="frame" @load="onLoad" @error="failed = true" />
        <div class="shade" />
      </div>
      <p v-if="failed" class="crop-fail">这张图读不出来，换一张。</p>
      <label class="zoom">
        <span>放大</span>
        <input type="range" min="1" max="4" step="0.01" :value="zoom" :disabled="!ready" @input="onSlider" />
      </label>
      <div class="crop-actions">
        <button type="button" class="btn btn-default" @click="emit('cancel')">取消</button>
        <button type="button" class="btn btn-primary" :disabled="!ready" @click="confirmCrop">用这块</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.crop-mask{
  position:fixed;inset:0;z-index:5200;display:flex;align-items:center;justify-content:center;
  background:rgba(15,23,42,.45);-webkit-app-region:no-drag;
}
.crop-card{
  width:392px;max-width:calc(100vw - 32px);background:#fff;border-radius:12px;
  padding:18px 20px 16px;box-shadow:0 16px 40px rgba(15,23,42,.18);
}
.crop-card h4{margin:0 0 6px;font-size:15px;}
.crop-note{margin:0 0 14px;font-size:12px;line-height:1.5;color:var(--sub);}
.crop-fail{margin:10px 0 0;font-size:12px;color:var(--danger);text-align:center;}
.stage{
  position:relative;width:320px;height:320px;margin:0 auto;overflow:hidden;
  border-radius:12px;background:#111;cursor:grab;touch-action:none;
}
.stage.grabbing{cursor:grabbing;}
.stage img{position:absolute;max-width:none;user-select:none;-webkit-user-drag:none;}
.shade{
  position:absolute;inset:0;pointer-events:none;
  background:rgba(15,23,42,.5);
  -webkit-mask:radial-gradient(circle at center, transparent 148px, #000 149px);
  mask:radial-gradient(circle at center, transparent 148px, #000 149px);
}
.zoom{display:flex;align-items:center;gap:10px;margin:14px auto 0;width:320px;font-size:12px;color:var(--sub);}
.zoom input{flex:1;min-width:0;}
.crop-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:16px;}
</style>
