<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { SiteQuota, StubSite } from '../../../electron/preload/api'
import { createSite, getSiteQuota, listSites } from '@/api/sites'
import { formatSiteQuota } from '@/shared/plan-quota'

const props = defineProps<{
  open: boolean
  currentId: string
}>()

const emit = defineEmits<{
  close: []
  pick: [id: string]
}>()

const router = useRouter()
const sites = ref<StubSite[]>([])
const hint = ref('')
const quota = ref<SiteQuota>({ used: 0, limit: 0, reached: false, plan: '未开通' })
const quotaText = computed(() => formatSiteQuota(quota.value.used, quota.value.limit))

const owned = computed(() => sites.value.filter((site) => site.owned))

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    hint.value = ''
    sites.value = await listSites()
    quota.value = await getSiteQuota()
  }
)

function actionLabel(site: StubSite): string {
  if (site.id === props.currentId) return '当前'
  if (site.status === 'dev') return '继续开发'
  if (site.status === 'online') return '去维护'
  return '继续做'
}

function pick(site: StubSite) {
  if (site.id === props.currentId) {
    emit('close')
    return
  }
  emit('pick', site.id)
}

async function onCreate() {
  if (quota.value.reached) {
    hint.value = `${quota.value.plan}最多 ${quota.value.limit} 个站点，请升级套餐或删除不用的站。`
    return
  }
  try {
    const site = await createSite()
    emit('pick', site.id)
  } catch (error) {
    hint.value = error instanceof Error ? error.message : '新建失败'
    quota.value = await getSiteQuota()
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="switch-root">
      <button type="button" class="mask" aria-label="关闭站点列表" @click="emit('close')" />
      <aside class="drawer" role="dialog" aria-label="选择站点">
        <header class="drawer-head">
          <div>
            <h2>切站点</h2>
            <p>选一个继续做，或去维护已经在做的站。</p>
          </div>
          <button type="button" class="close" aria-label="关闭" @click="emit('close')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" /></svg>
          </button>
        </header>

        <div class="list thin-scroll">
          <button
            v-for="site in owned"
            :key="site.id"
            type="button"
            class="row"
            :class="{ on: site.id === currentId }"
            @click="pick(site)"
          >
            <span class="dot" :class="site.status" />
            <span class="meta">
              <span class="name">{{ site.name }}</span>
              <span class="sub">{{ site.line2 }}</span>
            </span>
            <span class="go">{{ actionLabel(site) }}</span>
          </button>
          <p v-if="!owned.length" class="empty">还没有站点。下面开一个新的，或先去存一份草稿。</p>
        </div>

        <footer class="drawer-foot">
          <p v-if="hint" class="foot-hint">
            {{ hint }}
            <button v-if="quota.reached" type="button" class="hint-link" @click="router.push('/plans')">去升级</button>
          </p>
          <div class="foot-row">
            <span class="quota" :class="{ full: quota.reached }">站点 {{ quotaText }}</span>
            <button
              type="button"
              class="btn btn-primary create"
              :disabled="quota.reached"
              @click="onCreate"
            >{{ quota.reached ? '已达上限' : '开始新站点' }}</button>
          </div>
        </footer>
      </aside>
    </div>
  </Teleport>
</template>

<style scoped>
.switch-root{position:fixed;inset:0;z-index:80;}
.mask{position:absolute;inset:0;border:none;padding:0;background:rgba(15,23,42,.28);cursor:pointer;}
.drawer{
  position:absolute;top:0;right:0;bottom:0;width:320px;
  display:flex;flex-direction:column;background:#fff;
  border-left:1px solid var(--line);
  box-shadow:-16px 0 40px rgba(24,40,80,.12);
  animation:slide .18s ease-out;
  font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei","Segoe UI",sans-serif;
  -webkit-font-smoothing:antialiased;
}
@keyframes slide{
  from{transform:translateX(24px);opacity:.6;}
  to{transform:translateX(0);opacity:1;}
}
.drawer-head{
  display:flex;align-items:flex-start;justify-content:space-between;gap:12px;
  padding:18px 16px 14px;border-bottom:1px solid var(--line2);
}
.drawer-head h2{margin:0;font-size:17px;font-weight:600;letter-spacing:.02em;line-height:1.3;color:var(--text);}
.drawer-head p{margin:6px 0 0;font-size:13px;line-height:1.55;letter-spacing:.02em;color:var(--sub);}
.close{
  width:32px;height:32px;border:none;border-radius:8px;background:transparent;color:var(--sub);
  display:flex;align-items:center;justify-content:center;cursor:pointer;flex:0 0 32px;
}
.close:hover{background:#F4F6FA;color:var(--text);}
.close svg{width:16px;height:16px;}
.list{flex:1;min-height:0;overflow:auto;padding:10px 10px 16px;}
.row{
  width:100%;display:flex;align-items:center;gap:10px;padding:12px 12px;
  border:1px solid transparent;border-radius:10px;background:transparent;
  text-align:left;cursor:pointer;font:inherit;
}
.row:hover{background:#F7F8FB;border-color:var(--line2);}
.row.on{background:var(--brand-soft);border-color:var(--brand-border);}
.dot{width:8px;height:8px;border-radius:50%;flex:0 0 8px;background:#94A3B8;}
.dot.draft{background:#64748B;}
.dot.dev{background:#D97706;}
.dot.online{background:#16A34A;}
.meta{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;}
.name{
  font-size:14px;font-weight:600;letter-spacing:.02em;line-height:1.35;color:var(--text);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.sub{
  font-size:12px;font-weight:400;letter-spacing:.03em;line-height:1.45;color:var(--sub);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.go{flex:0 0 auto;font-size:12px;font-weight:600;letter-spacing:.02em;color:var(--brand-deep);}
.row.on .go{color:var(--brand);}
.empty{margin:16px 8px;font-size:13px;line-height:1.55;color:var(--muted);}
.drawer-foot{padding:12px 16px 16px;border-top:1px solid var(--line2);}
.foot-hint{margin:0 0 10px;font-size:12px;line-height:1.5;color:var(--warn);}
.hint-link{
  margin-left:6px;border:none;background:transparent;color:var(--brand-deep);
  font:inherit;font-weight:600;cursor:pointer;padding:0;
}
.foot-row{display:flex;flex-direction:column;gap:8px;}
.quota{font-size:12px;color:var(--sub);}
.quota.full{color:var(--warn);font-weight:600;}
.create{width:100%;justify-content:center;}
.create:disabled{opacity:.55;cursor:not-allowed;}
</style>
