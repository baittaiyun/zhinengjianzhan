<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import * as localenvApi from '@/api/localenv'

const emit = defineEmits<{ ready: [] }>()
const router = useRouter()
const loading = ref(true)
const error = ref('')
const missing = ref(false)

async function check() {
  loading.value = true
  error.value = ''
  missing.value = false
  try {
    const result = await localenvApi.detect(false)
    const ready = result.items.some((item) => item.status === 'ready')
    if (ready) {
      emit('ready')
      return
    }
    missing.value = true
  } catch (err) {
    error.value = err instanceof Error ? err.message : '检测失败'
  } finally {
    loading.value = false
  }
}

function goInstall() {
  void router.push('/localenv')
}

onMounted(() => {
  void check()
})
</script>

<template>
  <div class="prepare">
    <p v-if="loading" class="lead">正在检测这台电脑的本地环境…</p>
    <template v-else-if="error">
      <p class="lead">环境没有检测完。</p>
      <p class="sub">{{ error }}</p>
      <button type="button" class="btn btn-primary" @click="check">重新检测</button>
    </template>
    <template v-else-if="missing">
      <p class="lead">还没有可用的本地环境。</p>
      <p class="sub">开发前要先装好小皮面板或宝塔 Windows。装好后再回来检测。</p>
      <div class="actions">
        <button type="button" class="btn btn-primary" @click="goInstall">去一键安装</button>
        <button type="button" class="btn btn-default" @click="check">重新检测</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.prepare{
  flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;
  gap:10px;padding:32px 36px;background:#F8FAFD;
}
.lead{margin:0;font-size:16px;font-weight:700;color:var(--text);}
.sub{margin:0;max-width:460px;font-size:13px;line-height:1.6;color:var(--muted);}
.actions{display:flex;gap:8px;}
</style>
