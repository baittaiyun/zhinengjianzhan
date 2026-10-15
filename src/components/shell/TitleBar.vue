<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'

defineProps<{ title?: string; web?: boolean }>()

type WinAction = 'minimize' | 'toggleMaximize' | 'close'

function describe(el: Element | null): string {
  if (!el) return 'null'
  const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : ''
  const title = el.getAttribute('title')
  return `${el.tagName.toLowerCase()}${cls}${title ? `[${title}]` : ''}`
}

function trace(line: string): void {
  window.electronAPI.window.trace(line)
}

function run(action: WinAction): void {
  trace(`click ${action}`)
  window.electronAPI.window[action]().then(
    (res) => trace(`${action} 返回 ${JSON.stringify(res)}`),
    (err: unknown) => trace(`${action} 出错 ${err instanceof Error ? err.message : String(err)}`)
  )
}

function onPointerDown(e: PointerEvent): void {
  if (e.clientY > 48 || e.clientX < window.innerWidth - 160) return
  const hit = document.elementFromPoint(e.clientX, e.clientY)
  const target = e.target instanceof Element ? e.target : null
  trace(
    `pointerdown x=${e.clientX} y=${e.clientY} w=${window.innerWidth} target=${describe(target)} top=${describe(hit)} btn=${describe(hit?.closest('.win-btns button') ?? null)} focus=${document.hasFocus()}`
  )
}

onMounted(() => window.addEventListener('pointerdown', onPointerDown, true))
onUnmounted(() => window.removeEventListener('pointerdown', onPointerDown, true))
</script>

<template>
  <div v-if="web" class="winbar web">
    <span class="dot r"></span><span class="dot y"></span><span class="dot g"></span>
    <span class="url">https://admin.btyit.com{{ $route.path.replace('/ops', '') || '/login' }}</span>
    <span class="cap">运营后台预览 · stub</span>
    <div class="win-btns">
      <button type="button" title="最小化" @click="run('minimize')">
        <svg viewBox="0 0 10 10" aria-hidden="true"><rect x="1" y="4.4" width="8" height="1.2" rx="0.3" fill="currentColor" /></svg>
      </button>
      <button type="button" title="最大化" @click="run('toggleMaximize')">
        <svg viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.15"><rect x="1.4" y="1.4" width="7.2" height="7.2" rx="0.4" /></svg>
      </button>
      <button type="button" class="close" title="关闭" @click="run('close')">
        <svg viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><path d="M2 2l6 6M8 2L2 8" /></svg>
      </button>
    </div>
  </div>
  <div v-else class="win-float">
    <div class="win-btns">
      <button type="button" title="最小化" @click="run('minimize')">
        <svg viewBox="0 0 10 10" aria-hidden="true"><rect x="1" y="4.4" width="8" height="1.2" rx="0.3" fill="currentColor" /></svg>
      </button>
      <button type="button" title="最大化" @click="run('toggleMaximize')">
        <svg viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.15"><rect x="1.4" y="1.4" width="7.2" height="7.2" rx="0.4" /></svg>
      </button>
      <button type="button" class="close" title="关闭" @click="run('close')">
        <svg viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><path d="M2 2l6 6M8 2L2 8" /></svg>
      </button>
    </div>
  </div>
</template>
