<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { createSite, getSiteQuota, listSites, removeSite as removeOwnedSite } from '@/api/sites'
import type { SiteQuota, StubSite } from '../../../electron/preload/api'
import SiteCard from '@/components/sites/SiteCard.vue'
import SiteQuotaChip from '@/components/sites/SiteQuotaChip.vue'

const PAGE_SIZE = 9

type StatusFilter = 'all' | StubSite['status']

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'online', label: '线上' },
  { id: 'dev', label: '开发中' },
  { id: 'draft', label: '草稿' }
]

const router = useRouter()
const sites = ref<StubSite[]>([])
const q = ref('')
const statusFilter = ref<StatusFilter>('all')
const hint = ref('')
const page = ref(1)
const quota = ref<SiteQuota>({ used: 0, limit: 5, reached: false, plan: '专业版' })

async function reload() {
  sites.value = await listSites()
  quota.value = await getSiteQuota()
}

onMounted(() => {
  void reload()
})

const searchMatched = computed(() => {
  const s = q.value.trim().toLowerCase()
  if (!s) return sites.value
  return sites.value.filter((it) => `${it.name}${it.domain}${it.line1}${it.line2}`.toLowerCase().includes(s))
})

const filterCounts = computed(() => {
  const base = searchMatched.value
  return {
    all: base.length,
    online: base.filter((it) => it.status === 'online').length,
    dev: base.filter((it) => it.status === 'dev').length,
    draft: base.filter((it) => it.status === 'draft').length
  }
})

const filtered = computed(() => {
  if (statusFilter.value === 'all') return searchMatched.value
  return searchMatched.value.filter((it) => it.status === statusFilter.value)
})

const totalPages = computed(() => Math.max(1, Math.ceil(filtered.value.length / PAGE_SIZE)))

const paged = computed(() => {
  const start = (page.value - 1) * PAGE_SIZE
  return filtered.value.slice(start, start + PAGE_SIZE)
})

watch([q, statusFilter], () => {
  page.value = 1
})

watch(totalPages, (n) => {
  if (page.value > n) page.value = n
})

function goPage(n: number) {
  if (n < 1 || n > totalPages.value) return
  page.value = n
}

async function goCreate() {
  if (quota.value.reached) {
    hint.value = `${quota.value.plan}最多 ${quota.value.limit} 个站点，请升级套餐或删除不用的站。`
    return
  }
  try {
    const site = await createSite()
    void router.push({ path: '/build', query: { site: site.id } })
  } catch (error) {
    hint.value = error instanceof Error ? error.message : '新建失败'
    quota.value = await getSiteQuota()
  }
}

function goBuild(site?: StubSite) {
  if (site) {
    void router.push({ path: '/build', query: { site: site.id } })
    return
  }
  void goCreate()
}

function goVersions(site: StubSite) {
  void router.push({ path: '/sites/versions', query: { site: site.id } })
}

function visit(site: StubSite) {
  if (site.domain) {
    hint.value = `还不能在浏览器打开：${site.domain}`
    return
  }
  hint.value = '这个站还没上线，没有可访问的域名。'
}

async function removeSite(site: StubSite) {
  if (!window.confirm(`删除「${site.name}」的本地对话和需求表？`)) return
  try {
    await removeOwnedSite(site.id)
    await reload()
    hint.value = `已删除「${site.name}」`
  } catch (error) {
    hint.value = error instanceof Error ? error.message : '删除失败'
  }
}
</script>

<template>
  <div class="page">
    <div class="page-body thin-scroll">
      <div class="page-inner">
      <div class="toolbar">
        <label class="search">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3-3"/></svg>
          <input v-model="q" class="input" placeholder="搜索站点" />
        </label>
        <div style="flex:1;"></div>
      </div>

      <div class="sites-main" data-tour="sites-main">
        <div class="filter-row" data-tour="sites-filter">
          <div class="filter-chips" role="tablist" aria-label="站点筛选">
            <button
              v-for="opt in STATUS_FILTERS"
              :key="opt.id"
              type="button"
              class="filter-chip"
              :class="{ on: statusFilter === opt.id }"
              role="tab"
              :aria-selected="statusFilter === opt.id"
              @click="statusFilter = opt.id"
            >
              {{ opt.label }}
              <span class="chip-count">{{ filterCounts[opt.id] }}</span>
            </button>
          </div>
          <div class="create-wrap">
            <SiteQuotaChip :quota="quota" />
            <button
              type="button"
              class="btn btn-primary create"
              :disabled="quota.reached"
              @click="goCreate"
            >{{ quota.reached ? '已达上限' : '+ 开始 AI 建站' }}</button>
          </div>
        </div>
        <p v-if="hint" class="ai-live hint">
          {{ hint }}
          <button v-if="quota.reached" type="button" class="hint-link" @click="router.push('/plans')">去升级</button>
        </p>

        <div class="board">
          <SiteCard
            v-for="s in paged"
            :key="s.id"
            :site="s"
            @enter="goBuild(s)"
            @versions="goVersions(s)"
            @visit="visit(s)"
            @remove="removeSite(s)"
          />
        </div>
        <p v-if="!sites.length" class="muted empty">还没有站点。点右上角「开始 AI 建站」开一个。</p>
        <p v-else-if="!filtered.length" class="muted empty">没有匹配的站点。</p>
      </div>
      </div>
    </div>

    <nav v-if="filtered.length > PAGE_SIZE" class="pager" aria-label="站点分页">
      <div class="pager-track">
        <span class="pager-meta">共 {{ filtered.length }} 个站点 · 第 {{ page }} / {{ totalPages }} 页</span>
        <span class="pager-divider" aria-hidden="true"></span>
        <button type="button" class="pg-arrow" :disabled="page <= 1" aria-label="上一页" @click="goPage(page - 1)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <div class="pg-nums">
          <button
            v-for="n in totalPages"
            :key="n"
            type="button"
            class="pg-num"
            :class="{ on: n === page }"
            @click="goPage(n)"
          >{{ n }}</button>
        </div>
        <button type="button" class="pg-arrow" :disabled="page >= totalPages" aria-label="下一页" @click="goPage(page + 1)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
      </div>
    </nav>
  </div>
</template>

<style scoped>
.page{
  position:relative;height:100%;min-height:0;display:flex;flex-direction:column;
  padding:8px 0 0;box-sizing:border-box;
}
.page-body{flex:1;min-height:0;overflow:auto;}
.page-inner{padding:0 28px 76px;}
.hint{margin-bottom:14px;}
.empty{margin-top:24px;}
.toolbar{display:flex;align-items:center;gap:12px;margin-bottom:14px;min-height:32px;padding-right:138px;}
.sites-main{
  padding:12px;border-radius:12px;border:1px solid transparent;
}
.filter-row{
  display:flex;align-items:center;gap:12px;margin-bottom:18px;width:100%;
}
.filter-chips{
  display:flex;flex-wrap:wrap;align-items:center;gap:8px;flex:1;min-width:0;
}
.filter-chip{
  display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;
  border:1px solid var(--line2);background:#fff;font-size:13px;color:var(--sub);
  cursor:pointer;font-family:inherit;transition:background .15s,border-color .15s,color .15s;
}
.filter-chip:hover{border-color:#CBD5E1;color:var(--text);}
.filter-chip.on{
  background:var(--brand-soft);border-color:var(--brand-border);color:var(--brand-deep);font-weight:600;
}
.chip-count{
  min-width:18px;height:18px;padding:0 5px;border-radius:999px;
  background:#EEF1F6;font-size:11px;font-weight:700;line-height:18px;text-align:center;color:var(--muted);
}
.filter-chip.on .chip-count{background:var(--brand-ring);color:var(--brand-deep);}
.search{
  display:flex;align-items:center;gap:8px;background:#fff;border:1px solid var(--line);border-radius:22px;
  padding:0 14px;width:min(420px,46%);-webkit-app-region:no-drag;
}
.search svg{width:16px;height:16px;color:var(--muted);flex:0 0 16px;}
.search .input{border:none;padding:9px 0;background:transparent;}
.create-wrap{margin-left:auto;display:flex;align-items:center;gap:10px;flex:0 0 auto;}
.create{border-radius:14px;padding:10px 18px;font-weight:600;}
.create:disabled{opacity:.55;cursor:not-allowed;}
.hint-link{
  margin-left:8px;border:none;background:transparent;color:var(--brand-deep);
  font:inherit;font-weight:600;cursor:pointer;padding:0;
}
.board{
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:20px;
  width:100%;
  -webkit-app-region:no-drag;
}
.pager{
  position:absolute;left:0;right:0;bottom:0;z-index:2;
  display:flex;justify-content:center;padding:12px 28px 16px;
  background:linear-gradient(180deg,rgba(243,245,250,0) 0%,rgba(243,245,250,.78) 38%,rgba(243,245,250,.92) 100%);
  backdrop-filter:blur(14px) saturate(1.15);
  -webkit-backdrop-filter:blur(14px) saturate(1.15);
  border-top:1px solid rgba(255,255,255,.55);
  -webkit-app-region:no-drag;
}
.pager-track{
  display:inline-flex;align-items:center;gap:2px;padding:4px 6px 4px 14px;
  background:rgba(255,255,255,.68);
  backdrop-filter:blur(20px) saturate(1.35);
  -webkit-backdrop-filter:blur(20px) saturate(1.35);
  border:1px solid rgba(255,255,255,.82);
  border-radius:999px;
  box-shadow:0 4px 18px rgba(32,48,80,.07),inset 0 1px 0 rgba(255,255,255,.92);
}
.pager-meta{font-size:12px;color:var(--sub);white-space:nowrap;padding-right:2px;}
.pager-divider{width:1px;height:20px;background:var(--line2);margin:0 6px 0 4px;}
.pg-nums{display:flex;align-items:center;gap:2px;padding:0 2px;}
.pg-arrow{
  width:34px;height:34px;border:none;border-radius:50%;background:transparent;
  color:var(--sub);cursor:pointer;display:flex;align-items:center;justify-content:center;
  font-family:inherit;transition:background .15s,color .15s;
}
.pg-arrow svg{width:16px;height:16px;}
.pg-arrow:hover:not(:disabled){background:rgba(243,245,249,.85);color:var(--text);}
.pg-arrow:disabled{opacity:.35;cursor:not-allowed;}
.pg-num{
  min-width:34px;height:34px;padding:0 10px;border:none;border-radius:999px;
  background:transparent;font-size:13px;font-weight:500;color:var(--sub);
  cursor:pointer;font-family:inherit;transition:background .15s,color .15s;
}
.pg-num:hover:not(.on){background:rgba(243,245,249,.85);color:var(--text);}
.pg-num.on{background:var(--brand);color:#fff;font-weight:600;box-shadow:0 2px 8px rgba(46,107,230,.28);}
</style>
