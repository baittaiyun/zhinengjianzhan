<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import type { SiteQuota } from '../../../electron/preload/api'

const props = defineProps<{
  quota: SiteQuota
}>()

const router = useRouter()
const limitText = computed(() => {
  if (props.quota.plan === '未开通') return '—'
  return props.quota.limit === null ? '不限' : String(props.quota.limit)
})

function goSites() {
  void router.push('/sites')
}
</script>

<template>
  <button
    type="button"
    class="quota-chip"
    :class="{ full: quota.reached }"
    title="查看我的站点"
    @click="goSites"
  >
    <span class="lbl">我的站点</span>
    <span class="num">{{ quota.used }}<em>/{{ limitText }}</em></span>
  </button>
</template>

<style scoped>
.quota-chip{
  display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 10px 0 12px;
  border:1px solid var(--line);border-radius:999px;background:#fff;
  cursor:pointer;font-family:inherit;white-space:nowrap;
}
.quota-chip:hover{border-color:var(--brand-border);background:var(--brand-soft);}
.quota-chip.full{border-color:#F3D7A8;background:var(--warn-soft);}
.lbl{font-size:12px;font-weight:600;letter-spacing:.02em;color:var(--sub);}
.quota-chip:hover .lbl{color:var(--brand-deep);}
.quota-chip.full .lbl{color:var(--warn);}
.num{font-size:14px;font-weight:800;line-height:1;color:var(--text);font-variant-numeric:tabular-nums;}
.num em{font-style:normal;font-size:12px;font-weight:600;color:var(--muted);margin-left:1px;}
.quota-chip.full .num{color:var(--warn);}
.quota-chip.full .num em{color:#C9892A;}
</style>
