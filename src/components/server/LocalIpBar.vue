<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { localAddress } from '@/api/server'

const publicIp = ref('')
const lanIp = ref('')
const via = ref('')
const loading = ref(false)
const error = ref('')
const copied = ref(false)

const vpnExit = computed(() => /vpn|tun|tap|clash|wireguard/i.test(via.value))

async function load() {
  loading.value = true
  error.value = ''
  try {
    const address = await localAddress()
    publicIp.value = address.publicIp
    lanIp.value = address.lanIp
    via.value = address.via
  } catch (err) {
    publicIp.value = ''
    error.value = err instanceof Error ? err.message : '获取本机 IP 失败'
  } finally {
    loading.value = false
  }
}

async function copyIp() {
  if (!publicIp.value) return
  try {
    await navigator.clipboard.writeText(publicIp.value)
  } catch {
    const input = document.createElement('textarea')
    input.value = publicIp.value
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    input.remove()
  }
  copied.value = true
  window.setTimeout(() => {
    copied.value = false
  }, 1500)
}

onMounted(() => {
  void load()
})
</script>

<template>
  <div class="ip-bar">
    <div class="ip-main">
      <span class="ip-label">本机公网 IP</span>
      <strong class="ip-value">{{ loading ? '查询中…' : publicIp || '—' }}</strong>
      <button type="button" class="ip-act" :disabled="!publicIp" @click="copyIp">{{ copied ? '已复制' : '复制' }}</button>
      <button type="button" class="ip-act" :disabled="loading" @click="load">刷新</button>
    </div>
    <p v-if="error" class="ip-note">{{ error }}</p>
    <p v-else-if="vpnExit" class="ip-note warn">
      当前流量走「{{ via }}」，这个地址会变。白名单里写死一个，连出去时经常已经换成别的。先断开 {{ via }}，再点刷新，把新地址加进宝塔白名单并保存。
    </p>
    <p v-else class="ip-note">
      把公网 IP 填进宝塔「IP 白名单」并保存。
      <template v-if="lanIp">局域网 {{ lanIp }} 与服务器不在同一网段时不用填。</template>
    </p>
  </div>
</template>

<style scoped>
.ip-bar{
  margin-bottom:14px;padding:12px 14px;border:1px solid var(--brand-border);border-radius:12px;
  background:var(--brand-soft);
}
.ip-main{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}
.ip-label{font-size:13px;color:var(--sub);}
.ip-value{
  font-size:16px;letter-spacing:.02em;color:var(--brand-deep);
  font-family:Consolas,Menlo,monospace;
}
.ip-act{
  border:1px solid var(--brand-border);background:#fff;color:var(--brand-deep);
  border-radius:8px;padding:4px 10px;font-size:12px;cursor:pointer;font-family:inherit;
}
.ip-act:disabled{opacity:.5;cursor:default;}
.ip-note{margin:8px 0 0;font-size:12px;line-height:1.5;color:var(--muted);}
.ip-note.warn{color:#9A3412;}
</style>
