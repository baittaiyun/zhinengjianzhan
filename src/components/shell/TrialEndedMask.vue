<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSessionStore } from '@/stores/session'
import { isTrialEnded, trialLocksPath } from '@/shared/trial'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const now = ref(Date.now())
let timer = 0

const locked = computed(() => trialLocksPath(route.path) && isTrialEnded(session.user, now.value))

onMounted(() => {
  timer = window.setInterval(() => {
    now.value = Date.now()
  }, 1000)
})

onUnmounted(() => {
  window.clearInterval(timer)
})

function renew() {
  void router.push('/plans')
}
</script>

<template>
  <div v-if="locked" class="trial-mask">
    <div class="trial-card">
      <h3>体验已到期</h3>
      <p>请续费后再使用。</p>
      <button type="button" class="btn btn-primary" @click="renew">去续费</button>
    </div>
  </div>
</template>

<style scoped>
.trial-mask {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(16, 18, 24, 0.46);
  backdrop-filter: blur(3px);
}
.trial-card {
  width: min(360px, calc(100% - 48px));
  padding: 28px 28px 24px;
  border-radius: 16px;
  background: #fff;
  text-align: center;
  box-shadow: 0 18px 50px rgba(16, 18, 24, 0.18);
}
.trial-card h3 {
  margin: 0;
  font-size: 20px;
}
.trial-card p {
  margin: 10px 0 0;
  color: #5c6b82;
  font-size: 14px;
}
.trial-card .btn {
  margin-top: 18px;
}
</style>
