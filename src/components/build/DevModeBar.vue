<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import type { DevMode } from '../../../electron/preload/api'

defineProps<{ mode: DevMode }>()
const emit = defineEmits<{ pick: [DevMode] }>()

const open = ref(false)
const items: { id: DevMode; label: string }[] = [
  { id: 'talk', label: '对话' },
  { id: 'build', label: '开发' },
  { id: 'bug', label: '查 BUG' }
]

function labelOf(mode: DevMode): string {
  return items.find((item) => item.id === mode)?.label || '开发'
}

function toggle() {
  open.value = !open.value
}

function choose(id: DevMode) {
  open.value = false
  emit('pick', id)
}

function onDoc(event: MouseEvent) {
  const target = event.target
  if (!(target instanceof Node)) return
  const root = document.getElementById('dev-mode-drop')
  if (root && !root.contains(target)) open.value = false
}

document.addEventListener('mousedown', onDoc)
onBeforeUnmount(() => document.removeEventListener('mousedown', onDoc))
</script>

<template>
  <div id="dev-mode-drop" class="drop">
    <button type="button" class="trigger" :aria-expanded="open" @click="toggle">
      <span>{{ labelOf(mode) }}</span>
      <svg viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2.2 7.4 6 3.6l3.8 3.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    <ul v-if="open" class="menu" role="listbox">
      <li v-for="item in items" :key="item.id">
        <button type="button" class="item" :class="{ on: mode === item.id }" @click="choose(item.id)">
          {{ item.label }}
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.drop { position: relative; flex: 0 0 auto; }
.trigger {
  height: 36px;
  min-width: 72px;
  padding: 0 8px 0 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fff;
  color: var(--text);
  font-size: 12px;
  font-family: inherit;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  white-space: nowrap;
}
.trigger svg { width: 12px; height: 12px; }
.menu {
  position: absolute;
  left: 0;
  bottom: calc(100% + 6px);
  margin: 0;
  padding: 4px;
  list-style: none;
  min-width: 88px;
  width: max-content;
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 8px;
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.12);
  z-index: 5;
}
.item {
  width: 100%;
  height: 30px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  text-align: left;
  white-space: nowrap;
  font-size: 12px;
  font-family: inherit;
  color: var(--text);
  cursor: pointer;
}
.item.on { background: #eef2ff; color: #1747ff; font-weight: 650; }
.item:hover { background: #f5f8fe; }
</style>
