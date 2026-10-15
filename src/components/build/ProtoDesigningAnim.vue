<script setup lang="ts">
import { computed } from 'vue'
import LiveStatusText from '@/components/build/LiveStatusText.vue'

const props = defineProps<{ compact?: boolean; caption?: string }>()
const shown = computed(() => props.caption?.trim() || '正在设计中')
</script>

<template>
  <div class="design-anim" :class="{ compact }">
    <div class="canvas">
      <div class="chrome">
        <span /><span /><span />
      </div>
      <div class="wire">
        <div class="block hero shimmer" />
        <div class="row">
          <div class="block card shimmer delay-1" />
          <div class="block card shimmer delay-2" />
          <div class="block card shimmer delay-3" />
        </div>
        <div class="block bar shimmer delay-2" />
      </div>
      <div class="pen" aria-hidden="true">
        <svg viewBox="0 0 48 48" fill="none">
          <path d="M8 40l4-2 22-22-2-2L10 38l-2 2z" fill="#1747FF" opacity=".9" />
          <path d="M30 14l4 4" stroke="#6366F1" stroke-width="2.5" stroke-linecap="round" />
        </svg>
      </div>
      <div class="scan" aria-hidden="true" />
    </div>
    <p class="caption"><LiveStatusText :text="shown" /></p>
    <div class="progress" role="progressbar" :aria-label="shown">
      <div class="progress-track"><div class="progress-bar" /></div>
    </div>
  </div>
</template>

<style scoped>
.design-anim{
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;
  padding:24px 16px;text-align:center;
}
.design-anim.compact{gap:10px;padding:16px;}
.canvas{
  position:relative;width:min(320px,88%);aspect-ratio:4/3;border-radius:12px;
  background:linear-gradient(145deg,#f8fafc 0%,#eef2ff 100%);
  border:1px solid #e4e7ec;overflow:hidden;box-shadow:0 12px 40px rgba(23,71,255,.08);
}
.compact .canvas{width:200px;border-radius:10px;}
.chrome{
  display:flex;gap:6px;padding:10px 12px;border-bottom:1px solid #eaecf0;background:#fff;
}
.chrome span{width:8px;height:8px;border-radius:50%;background:#d0d5dd;}
.wire{padding:14px 16px 20px;display:flex;flex-direction:column;gap:12px;}
.block{border-radius:8px;background:#e8ecf4;}
.hero{height:72px;}
.compact .hero{height:48px;}
.row{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;}
.card{height:44px;}
.compact .card{height:32px;}
.bar{height:28px;width:70%;}
.shimmer{
  position:relative;overflow:hidden;
  animation:wire-pulse 2.4s ease-in-out infinite;
}
.delay-1{animation-delay:.25s;}
.delay-2{animation-delay:.5s;}
.delay-3{animation-delay:.75s;}
.shimmer::after{
  content:'';position:absolute;inset:0;
  background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.75) 50%,transparent 65%);
  transform:translateX(-120%);animation:shimmer 1.8s ease-in-out infinite;
}
.pen{
  position:absolute;right:14%;bottom:18%;width:36px;height:36px;
  animation:pen-draw 2.2s ease-in-out infinite;filter:drop-shadow(0 4px 8px rgba(23,71,255,.25));
}
.compact .pen{width:28px;height:28px;}
.scan{
  position:absolute;inset:0;background:linear-gradient(180deg,transparent,rgba(23,71,255,.06),transparent);
  animation:scan 2.8s linear infinite;pointer-events:none;
}
.caption{margin:0;font-size:13px;font-weight:600;color:#344054;}
.progress{width:min(280px,78%);}
.compact .progress{width:160px;}
.progress-track{height:4px;border-radius:999px;background:#e4e7ec;overflow:hidden;}
.progress-bar{
  height:100%;width:36%;border-radius:999px;background:linear-gradient(90deg,#1747FF,#6366F1);
  animation:progress-slide 1.6s ease-in-out infinite;
}
.compact .progress-track{height:3px;}
@keyframes progress-slide{
  0%{transform:translateX(-100%);}
  100%{transform:translateX(320%);}
}
@keyframes shimmer{to{transform:translateX(120%);}}
@keyframes wire-pulse{0%,100%{opacity:1;}50%{opacity:.72;}}
@keyframes pen-draw{
  0%,100%{transform:translate(0,0) rotate(-8deg);}
  50%{transform:translate(-12px,-8px) rotate(6deg);}
}
@keyframes scan{0%{transform:translateY(-100%);}100%{transform:translateY(100%);}}
</style>
