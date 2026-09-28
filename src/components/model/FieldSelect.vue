<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const model = defineModel<string>({ required: true })

const props = defineProps<{
  options: { id: string; label: string }[]
  label: string
}>()

const emit = defineEmits<{ change: [] }>()

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const panelStyle = ref({ top: '0px', left: '0px', width: '180px' })

const current = computed(() => props.options.find((item) => item.id === model.value)?.label || props.options[0]?.label || '')

function place() {
  const el = root.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const width = Math.round(rect.width)
  const height = Math.min(props.options.length * 36 + 12, 280)
  const gap = 6
  let top = rect.bottom + gap
  if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - gap - height)
  panelStyle.value = {
    top: `${Math.round(top)}px`,
    left: `${Math.round(rect.left)}px`,
    width: `${width}px`
  }
}

async function toggle() {
  open.value = !open.value
  if (!open.value) return
  await nextTick()
  place()
}

function choose(id: string) {
  const changed = model.value !== id
  model.value = id
  open.value = false
  if (changed) emit('change')
}

function onPointer(event: MouseEvent) {
  const target = event.target as Node
  if (root.value?.contains(target) || panel.value?.contains(target)) return
  open.value = false
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false
}

function onReflow() {
  if (open.value) place()
}

onMounted(() => {
  document.addEventListener('mousedown', onPointer)
  document.addEventListener('keydown', onKey)
  window.addEventListener('resize', onReflow)
  window.addEventListener('scroll', onReflow, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onPointer)
  document.removeEventListener('keydown', onKey)
  window.removeEventListener('resize', onReflow)
  window.removeEventListener('scroll', onReflow, true)
})
</script>

<template>
  <div ref="root" class="field-select">
    <button
      type="button"
      class="trigger input"
      :class="{ open }"
      :aria-label="label"
      :aria-expanded="open"
      @click="toggle"
    >
      <span>{{ current }}</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path d="M6 9l6 6 6-6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    <Teleport to="body">
      <div v-if="open" ref="panel" class="menu" role="listbox" :aria-label="label" :style="panelStyle">
        <button
          v-for="item in options"
          :key="item.id"
          type="button"
          class="item"
          role="option"
          :aria-selected="item.id === model"
          :class="{ on: item.id === model }"
          @click="choose(item.id)"
        >
          <span>{{ item.label }}</span>
          <svg v-if="item.id === model" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">
            <path d="M5 12.5l4.2 4.2L19 7.5" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.field-select{position:relative;min-width:0;}
.trigger{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  text-align:left;cursor:pointer;
}
.trigger span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.trigger svg{width:16px;height:16px;flex:0 0 16px;color:var(--muted);transition:transform .15s ease;}
.trigger.open{border-color:var(--brand);box-shadow:0 0 0 3px rgba(46,107,230,.12);}
.trigger.open svg{transform:rotate(180deg);color:var(--brand);}
.menu{
  position:fixed;z-index:5200;padding:6px;
  background:#fff;border:1px solid var(--line);border-radius:12px;
  box-shadow:0 16px 40px rgba(15,23,42,.14);
  -webkit-app-region:no-drag;
}
.item{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  width:100%;text-align:left;border:none;background:transparent;
  border-radius:8px;padding:8px 10px;font-size:13px;line-height:1.4;
  font-family:inherit;color:var(--text);cursor:pointer;
}
.item span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.item svg{width:14px;height:14px;flex:0 0 14px;color:var(--brand);}
.item:hover{background:var(--brand-soft);color:var(--brand-deep);}
.item.on{background:var(--brand-soft);color:var(--brand-deep);font-weight:700;}
</style>
