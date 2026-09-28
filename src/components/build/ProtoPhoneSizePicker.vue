<script setup lang="ts">
import { PHONE_SIZES, type PhoneSizeId } from './proto-phone-sizes'

const model = defineModel<PhoneSizeId>({ required: true })
</script>

<template>
  <div class="phone-sizes thin-scroll-dark" role="listbox" aria-label="手机尺寸">
    <button
      v-for="s in PHONE_SIZES"
      :key="s.id"
      type="button"
      role="option"
      :aria-selected="model === s.id"
      class="size-btn"
      :class="{ on: model === s.id }"
      :title="`${s.label} · ${s.width}×${s.height}`"
      @click="model = s.id"
    >
      <span class="lab">{{ s.label }}</span>
      <span class="dim">{{ s.width }}×{{ s.height }}</span>
    </button>
  </div>
</template>

<style scoped>
.phone-sizes{
  display:flex;flex-wrap:nowrap;gap:6px;overflow-x:auto;padding:1px 2px 3px;
}
.size-btn{
  flex-shrink:0;display:flex;flex-direction:column;align-items:flex-start;gap:1px;
  border:1px solid rgba(255,255,255,.12);border-radius:8px;background:rgba(255,255,255,.04);
  padding:4px 10px;cursor:pointer;font-family:inherit;text-align:left;
}
.size-btn .lab{font-size:11px;color:#c8d4e4;font-weight:600;line-height:1.3;}
.size-btn .dim{font-size:10px;color:#7a8799;font-variant-numeric:tabular-nums;line-height:1.2;}
.size-btn:hover{border-color:rgba(255,255,255,.22);background:rgba(255,255,255,.08);}
.size-btn.on{border-color:var(--brand);background:var(--brand-ring);}
.size-btn.on .lab{color:#fff;}
.size-btn.on .dim{color:#a8c4f5;}
</style>
