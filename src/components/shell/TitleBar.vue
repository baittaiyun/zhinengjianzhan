<script setup lang="ts">
defineProps<{ title?: string; web?: boolean }>()

function api() {
  return window.electronAPI.window
}
</script>

<template>
  <div v-if="web" class="winbar web">
    <span class="dot r"></span><span class="dot y"></span><span class="dot g"></span>
    <span class="url">https://admin.btyit.com{{ $route.path.replace('/ops', '') || '/login' }}</span>
    <span class="cap">运营后台预览 · stub</span>
    <div class="win-btns">
      <button type="button" title="最小化" @click="api().minimize()">
        <svg viewBox="0 0 10 10" aria-hidden="true"><rect x="1" y="4.4" width="8" height="1.2" rx="0.3" fill="currentColor" /></svg>
      </button>
      <button type="button" title="最大化" @click="api().toggleMaximize()">
        <svg viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.15"><rect x="1.4" y="1.4" width="7.2" height="7.2" rx="0.4" /></svg>
      </button>
      <button type="button" class="close" title="关闭" @click="api().close()">
        <svg viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><path d="M2 2l6 6M8 2L2 8" /></svg>
      </button>
    </div>
  </div>
  <div v-else class="win-float">
    <div class="win-btns">
      <button type="button" title="最小化" @click="api().minimize()">
        <svg viewBox="0 0 10 10" aria-hidden="true"><rect x="1" y="4.4" width="8" height="1.2" rx="0.3" fill="currentColor" /></svg>
      </button>
      <button type="button" title="最大化" @click="api().toggleMaximize()">
        <svg viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.15"><rect x="1.4" y="1.4" width="7.2" height="7.2" rx="0.4" /></svg>
      </button>
      <button type="button" class="close" title="关闭" @click="api().close()">
        <svg viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><path d="M2 2l6 6M8 2L2 8" /></svg>
      </button>
    </div>
  </div>
</template>
