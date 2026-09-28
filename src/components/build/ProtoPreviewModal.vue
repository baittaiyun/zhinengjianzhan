<script setup lang="ts">
import { computed } from 'vue'
import ProtoPhoneSizePicker from '@/components/build/ProtoPhoneSizePicker.vue'
import { getPhoneSize, type PhoneSizeId } from '@/components/build/proto-phone-sizes'

const modalViewport = defineModel<'phone' | 'pc'>('modalViewport', { default: 'pc' })
const modalFullscreen = defineModel<boolean>('modalFullscreen', { default: false })
const phoneSizeId = defineModel<PhoneSizeId>('phoneSizeId', { required: true })

defineProps<{
  open: boolean
  title: string
  zoom: number
  minZoom: number
  maxZoom: number
}>()

const emit = defineEmits<{
  close: []
  zoomIn: []
  zoomOut: []
  resetZoom: []
}>()

const phoneSize = computed(() => getPhoneSize(phoneSizeId.value))

function stageStyle(viewport: 'phone' | 'pc', zoomVal: number) {
  if (viewport === 'phone') {
    return {
      width: `${phoneSize.value.width}px`,
      height: `${phoneSize.value.height}px`,
      zoom: zoomVal / 100
    }
  }
  return { zoom: zoomVal / 100 }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="proto-modal-mask" @click.self="emit('close')">
      <div class="proto-modal" :class="{ fullscreen: modalFullscreen }">
        <header class="modal-head">
          <strong class="modal-title">{{ title }}</strong>
          <div class="modal-viewport" role="tablist" aria-label="预览设备">
            <button
              type="button"
              role="tab"
              :class="{ on: modalViewport === 'phone' }"
              @click="modalViewport = 'phone'"
            >手机</button>
            <button
              type="button"
              role="tab"
              :class="{ on: modalViewport === 'pc' }"
              @click="modalViewport = 'pc'"
            >PC</button>
          </div>
          <div class="modal-tools">
            <button type="button" title="缩小" :disabled="zoom <= minZoom" @click="emit('zoomOut')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M8 11h6"/></svg>
            </button>
            <button type="button" class="zoom-pct" title="重置" @click="emit('resetZoom')">{{ zoom }}%</button>
            <button type="button" title="放大" :disabled="zoom >= maxZoom" @click="emit('zoomIn')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M11 8v6M8 11h6"/></svg>
            </button>
            <i class="sep" aria-hidden="true" />
            <button type="button" title="全屏" @click="modalFullscreen = !modalFullscreen">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 3H5a2 2 0 00-2 2v3M16 3h3a2 2 0 012 2v3M8 21H5a2 2 0 01-2-2v-3M16 21h3a2 2 0 002-2v-3"/></svg>
            </button>
            <button type="button" title="关闭" @click="emit('close')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18" stroke-linecap="round"/></svg>
            </button>
          </div>
        </header>
        <div v-if="modalViewport === 'phone'" class="modal-phone-bar">
          <ProtoPhoneSizePicker v-model="phoneSizeId" />
        </div>
        <div class="modal-body thin-scroll-dark" :class="modalViewport">
          <div
            class="modal-stage"
            :class="modalViewport"
            :style="stageStyle(modalViewport, zoom)"
          >
            <slot />
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.proto-modal-mask{
  position:fixed;inset:0;z-index:4000;
  background:rgba(15,20,36,.42);backdrop-filter:blur(3px);
  display:flex;align-items:center;justify-content:center;padding:24px;
}
.proto-modal{
  width:min(96vw,1440px);height:88vh;max-width:100%;
  border-radius:12px;overflow:hidden;background:#1a1f27;
  border:1px solid rgba(255,255,255,.08);
  box-shadow:0 20px 60px rgba(0,0,0,.45);
  display:flex;flex-direction:column;
}
.proto-modal.fullscreen{width:100vw;height:100vh;max-width:none;border-radius:0;border:0;}
.modal-head{
  flex:0 0 auto;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;
  padding:0 10px 0 14px;height:45px;border-bottom:1px solid rgba(255,255,255,.08);background:#151b22;
}
.modal-title{
  font-size:13px;font-weight:700;color:#e8eef7;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;justify-self:start;
}
.modal-viewport{
  display:inline-flex;border:1px solid rgba(255,255,255,.12);border-radius:8px;overflow:hidden;justify-self:center;
}
.modal-viewport button{
  border:0;background:transparent;color:#a8b4c6;padding:5px 14px;font-size:12px;cursor:pointer;font-family:inherit;
}
.modal-viewport button.on{background:var(--brand);color:#fff;font-weight:600;}
.modal-tools{display:flex;align-items:center;gap:2px;justify-self:end;}
.modal-tools button{
  width:26px;height:26px;border:0;border-radius:6px;background:transparent;color:#e8eef7;
  display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0;
}
.modal-tools button svg{width:14px;height:14px;}
.modal-tools button:hover{background:rgba(255,255,255,.1);}
.modal-tools button:disabled{opacity:.35;cursor:default;}
.modal-tools .zoom-pct{
  width:auto;min-width:36px;padding:0 6px;font-size:11px;color:#a8b4c6;font-variant-numeric:tabular-nums;
}
.modal-tools .sep{width:1px;height:14px;margin:0 3px;background:rgba(255,255,255,.16);}
.modal-phone-bar{
  flex:0 0 auto;padding:6px 12px 4px;border-bottom:1px solid rgba(255,255,255,.06);background:#12161d;
}
.modal-body{
  flex:1;min-height:0;overflow:auto;display:flex;background:#1a1f27;
}
.modal-body.pc{align-items:stretch;justify-content:stretch;padding:0;}
.modal-body.phone{align-items:center;justify-content:center;padding:20px;}
.modal-stage{background:#fff;overflow:hidden;}
.modal-stage.pc{
  flex:1;width:100%;min-width:0;min-height:100%;height:100%;
  border-radius:0;box-shadow:none;
}
.modal-stage.phone{
  max-width:calc(100% - 40px);max-height:calc(100% - 40px);
  border-radius:18px;flex-shrink:0;box-shadow:0 12px 40px rgba(0,0,0,.35);
}
.modal-stage :deep(.proto-frame){
  width:100%;height:100%;min-height:100%;display:block;border:0;background:#fff;
}
</style>
