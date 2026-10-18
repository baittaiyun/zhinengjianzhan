<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()
const empty = ref(false)
const shut = ref(false)
const shown = computed(() => empty.value && !shut.value && route.path !== '/plans' && route.path !== '/login')

const off = window.electronAPI.model.onSupply(({ supply, blocked }) => {
  const now = supply.mode === 'platform' && Number(supply.balance) <= 0
  if (blocked || (now && !empty.value)) shut.value = false
  empty.value = now || blocked
})
onUnmounted(off)

onMounted(async () => {
  const res = await window.electronAPI.model.supply()
  if (res.ok) empty.value = res.data.mode === 'platform' && Number(res.data.balance) <= 0
})

function goPlans() {
  shut.value = true
  void router.push('/plans')
}
</script>

<template>
  <div v-if="shown" class="low-bar" role="alert">
    <div class="low-text">
      <strong>模型余额已用完</strong>
      <span>AI 已暂停，充值后可继续使用</span>
    </div>
    <button type="button" class="low-go" @click="goPlans">去充值</button>
    <button type="button" class="low-x" aria-label="关闭" @click="shut = true">×</button>
  </div>
</template>

<style scoped>
.low-bar{position:fixed;right:20px;bottom:20px;z-index:900;display:flex;align-items:center;gap:12px;padding:12px 14px;background:#fff;border:1px solid #F3C2C4;border-left:4px solid #D9363E;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.12);}
.low-text{display:flex;flex-direction:column;gap:2px;font-size:13px;color:#666;}
.low-text strong{font-size:14px;color:#D9363E;}
.low-go{padding:6px 14px;border:0;border-radius:6px;background:#D9363E;color:#fff;font-size:13px;cursor:pointer;}
.low-x{border:0;background:none;color:#999;font-size:18px;line-height:1;cursor:pointer;}
</style>
