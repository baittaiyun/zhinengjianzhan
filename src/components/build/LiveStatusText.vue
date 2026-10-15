<script setup lang="ts">
defineProps<{ text: string }>()
</script>

<template>
  <span class="live-line">
    <span :key="text" class="live-words">{{ text }}</span>
    <span class="live-dots" aria-hidden="true"><i /><i /><i /></span>
  </span>
</template>

<style scoped>
.live-line{display:inline-flex;align-items:flex-end;gap:1px;max-width:100%;}
.live-words{
  animation:live-in .35s ease;
}
.live-dots{display:inline-flex;gap:3px;margin-left:3px;padding-bottom:3px;flex-shrink:0;}
.live-dots i{
  width:4px;height:4px;border-radius:50%;background:currentColor;opacity:.3;
  animation:live-dot 1.2s ease-in-out infinite;
}
.live-dots i:nth-child(2){animation-delay:.16s;}
.live-dots i:nth-child(3){animation-delay:.32s;}
@keyframes live-dot{
  0%,80%,100%{opacity:.28;transform:translateY(0);}
  40%{opacity:1;transform:translateY(-3px);}
}
@keyframes live-in{from{opacity:0;transform:translateY(4px);}to{opacity:1;transform:none;}}
</style>
