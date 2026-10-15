<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import BrandMark from '@/components/brand/BrandMark.vue'
import { INSTALL_SPLASH_MS } from '@/components/shell/install-splash-phases'

const emit = defineEmits<{ finish: [] }>()

const leaving = ref(false)

let finishTimer = 0
let leaveTimer = 0

onMounted(() => {
  finishTimer = window.setTimeout(() => {
    leaving.value = true
    leaveTimer = window.setTimeout(() => emit('finish'), 400)
  }, INSTALL_SPLASH_MS)
})

onUnmounted(() => {
  window.clearTimeout(finishTimer)
  window.clearTimeout(leaveTimer)
})
</script>

<template>
  <div class="install-splash" :class="{ leave: leaving }" role="status" aria-label="正在加载">
    <div class="splash-drag" aria-hidden="true" />
    <div class="splash-stage">
      <div class="splash-hero">
        <div class="splash-icon-block">
          <div class="splash-effects" aria-hidden="true">
            <div class="splash-beam splash-beam-l" />
            <div class="splash-beam splash-beam-r" />
            <div class="splash-glint" />
            <span class="splash-orb splash-orb-1" />
            <span class="splash-orb splash-orb-2" />
            <span class="splash-orb splash-orb-3" />
          </div>
          <div class="splash-ring-wrap">
            <div class="splash-glow-floor" aria-hidden="true" />
            <div class="splash-ripple splash-ripple-a" />
            <div class="splash-ripple splash-ripple-b" />
            <div class="splash-ring" />
            <div class="splash-ring splash-ring-inner" />
            <div class="splash-mark">
              <BrandMark :size="58" />
            </div>
          </div>
        </div>
        <p class="splash-brand">建站智脑</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.install-splash {
  position: fixed;
  inset: 0;
  z-index: 20000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  pointer-events: none;
}

.install-splash.leave .splash-stage {
  animation: splash-out 0.4s ease forwards;
}

.splash-drag {
  position: absolute;
  top: 0;
  left: 0;
  right: 142px;
  height: 42px;
  -webkit-app-region: drag;
  pointer-events: auto;
}

.splash-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.splash-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.splash-icon-block {
  position: relative;
  width: 240px;
  min-height: 108px;
  padding: 6px 0 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: visible;
}

.splash-effects {
  position: absolute;
  inset: 0;
  overflow: visible;
  pointer-events: none;
}

/* 底光：贴在圆环下缘，模糊渐隐，避免容器裁切硬边 */
.splash-glow-floor {
  position: absolute;
  z-index: 0;
  left: 50%;
  top: 72%;
  width: 132px;
  height: 72px;
  margin-left: -66px;
  background: radial-gradient(
    ellipse 90% 75% at 50% 8%,
    rgba(56, 189, 248, 0.36) 0%,
    rgba(46, 107, 230, 0.14) 48%,
    transparent 78%
  );
  filter: blur(11px);
  opacity: 0;
  transform: translateY(6px) scaleX(0.55);
  animation: splash-floor-in 0.8s cubic-bezier(0.22, 1, 0.36, 1) forwards;
  pointer-events: none;
}

/* 两侧水平流光汇入 */
.splash-beam {
  position: absolute;
  width: 86px;
  height: 2.5px;
  border-radius: 99px;
  opacity: 0;
  pointer-events: none;
}

.splash-beam-l {
  left: 4px;
  top: calc(50% - 8px);
  background: linear-gradient(90deg, transparent, rgba(126, 176, 255, 0.15) 20%, rgba(56, 189, 248, 0.85));
  animation: splash-beam-l 0.78s cubic-bezier(0.22, 1, 0.36, 1) 0.06s forwards;
}

.splash-beam-r {
  right: 4px;
  top: calc(50% + 8px);
  background: linear-gradient(270deg, transparent, rgba(126, 176, 255, 0.15) 20%, rgba(56, 189, 248, 0.85));
  animation: splash-beam-r 0.78s cubic-bezier(0.22, 1, 0.36, 1) 0.14s forwards;
}

/* 单次斜向扫光（镜头反光） */
.splash-glint {
  position: absolute;
  width: 156px;
  height: 42px;
  left: 50%;
  top: 50%;
  margin: -21px 0 0 -78px;
  background: linear-gradient(
    108deg,
    transparent 42%,
    rgba(255, 255, 255, 0.38) 50%,
    transparent 58%
  );
  transform: rotate(-14deg) translateX(-90px);
  opacity: 0;
  pointer-events: none;
  animation: splash-glint 0.62s ease 0.22s forwards;
}

/* 柔光斑从两侧飘入 */
.splash-orb {
  position: absolute;
  border-radius: 50%;
  background: rgba(126, 176, 255, 0.55);
  filter: blur(5px);
  opacity: 0;
  pointer-events: none;
}

.splash-orb-1 {
  width: 10px;
  height: 10px;
  left: 16px;
  top: 42%;
  animation: splash-orb-l 0.95s ease 0.1s forwards;
}

.splash-orb-2 {
  width: 7px;
  height: 7px;
  right: 18px;
  top: 46%;
  animation: splash-orb-r 0.95s ease 0.18s forwards;
}

.splash-orb-3 {
  width: 12px;
  height: 12px;
  left: 22px;
  top: 54%;
  animation: splash-orb-l 1s ease 0.26s forwards;
}

.splash-ring-wrap {
  position: relative;
  z-index: 1;
  width: 108px;
  height: 108px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: visible;
}

.splash-ripple {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1.5px solid rgba(46, 107, 230, 0.45);
  opacity: 0;
  animation: splash-ripple 1.8s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.splash-ripple-b {
  animation-delay: 0.22s;
}

.splash-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: conic-gradient(
    from 0deg,
    #2E6BE6 0deg,
    #38BDF8 90deg,
    #7EB0FF 180deg,
    #A78BFA 270deg,
    #2E6BE6 360deg
  );
  animation: splash-spin 2.8s linear infinite;
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px));
  mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px));
  opacity: 0;
  animation-name: splash-spin, splash-ring-in;
  animation-duration: 2.8s, 0.5s;
  animation-timing-function: linear, cubic-bezier(0.22, 1, 0.36, 1);
  animation-iteration-count: infinite, 1;
  animation-fill-mode: none, forwards;
}

.splash-ring-inner {
  inset: 12px;
  background: conic-gradient(
    from 180deg,
    rgba(46, 107, 230, 0.9) 0deg,
    rgba(56, 189, 248, 0.7) 120deg,
    rgba(46, 107, 230, 0.4) 240deg,
    rgba(46, 107, 230, 0.9) 360deg
  );
  animation: splash-spin-rev 3.6s linear infinite, splash-ring-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) 0.08s forwards;
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1px));
  mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1px));
  opacity: 0;
}

.splash-mark {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  filter: drop-shadow(0 8px 22px rgba(46, 107, 230, 0.42));
  transform: scale(0);
  animation: splash-mark-in 0.65s cubic-bezier(0.34, 1.56, 0.64, 1) 0.15s forwards;
}

.splash-brand {
  margin: 0;
  font-size: 19px;
  font-weight: 600;
  letter-spacing: 0.32em;
  padding-left: 0.32em;
  line-height: 1;
  color: #16295B;
  opacity: 0;
  transform: translateY(8px);
  animation: splash-brand-in 0.55s cubic-bezier(0.22, 1, 0.36, 1) 0.55s forwards;
  background: linear-gradient(90deg, #16295B 0%, #2E6BE6 45%, #38BDF8 55%, #16295B 100%);
  background-size: 200% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation-name: splash-brand-in, splash-shimmer;
  animation-duration: 0.55s, 2.4s;
  animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1), ease-in-out;
  animation-delay: 0.55s, 1.1s;
  animation-fill-mode: forwards, forwards;
  animation-iteration-count: 1, infinite;
}

@keyframes splash-spin {
  to { transform: rotate(360deg); }
}

@keyframes splash-spin-rev {
  to { transform: rotate(-360deg); }
}

@keyframes splash-ring-in {
  to { opacity: 1; }
}

@keyframes splash-mark-in {
  0% {
    transform: scale(0);
    opacity: 0;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}

@keyframes splash-ripple {
  0% {
    transform: scale(0.55);
    opacity: 0.7;
  }
  100% {
    transform: scale(1.35);
    opacity: 0;
  }
}

@keyframes splash-brand-in {
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes splash-shimmer {
  0%, 100% { background-position: 100% 0; }
  50% { background-position: 0 0; }
}

@keyframes splash-floor-in {
  to {
    opacity: 1;
    transform: translateY(0) scaleX(1);
  }
}

@keyframes splash-beam-l {
  0% {
    opacity: 0;
    transform: translateX(-24px) scaleX(0.6);
  }
  35% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: translateX(78px) scaleX(1);
  }
}

@keyframes splash-beam-r {
  0% {
    opacity: 0;
    transform: translateX(24px) scaleX(0.6);
  }
  35% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: translateX(-78px) scaleX(1);
  }
}

@keyframes splash-glint {
  0% {
    opacity: 0;
    transform: rotate(-14deg) translateX(-90px);
  }
  30% {
    opacity: 0.85;
  }
  100% {
    opacity: 0;
    transform: rotate(-14deg) translateX(90px);
  }
}

@keyframes splash-orb-l {
  0% {
    opacity: 0;
    transform: translateX(-28px);
  }
  40% {
    opacity: 0.75;
  }
  100% {
    opacity: 0;
    transform: translateX(58px);
  }
}

@keyframes splash-orb-r {
  0% {
    opacity: 0;
    transform: translateX(28px);
  }
  40% {
    opacity: 0.75;
  }
  100% {
    opacity: 0;
    transform: translateX(-58px);
  }
}

@keyframes splash-out {
  to {
    opacity: 0;
    transform: scale(0.96) translateY(-6px);
  }
}
</style>
