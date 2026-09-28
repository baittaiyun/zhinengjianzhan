<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { CompareKind, StubDiffRow, StubSite, StubVersion } from '../../../electron/preload/api'
import { getSite } from '@/api/sites'
import { diffVersions, listVersions, rollbackVersion } from '@/api/versions'

const route = useRoute()
const router = useRouter()
const siteId = computed(() => String(route.query.site || ''))
const site = ref<StubSite | null>(null)
const versions = ref<StubVersion[]>([])
const selectedId = ref('')
const compare = ref<CompareKind>('local-online')
const rows = ref<StubDiffRow[]>([])
const aiNote = ref('')
const confirmOpen = ref(false)
const result = ref('')

const selected = computed(() => versions.value.find((v) => v.id === selectedId.value) || null)

async function load() {
  site.value = await getSite(siteId.value)
  versions.value = await listVersions(siteId.value)
  selectedId.value = versions.value[0]?.id || ''
  await loadDiff()
}

async function loadDiff() {
  if (!selectedId.value) {
    rows.value = []
    aiNote.value = '该站点还没有上线快照。stub：未读磁盘。'
    return
  }
  const diff = await diffVersions(siteId.value, selectedId.value, compare.value)
  rows.value = diff.rows
  aiNote.value = diff.aiNote
}

onMounted(load)
watch(siteId, load)
watch([selectedId, compare], loadDiff)

function changeLabel(c: StubDiffRow['change']): string {
  if (c === 'added') return '新增'
  if (c === 'removed') return '删除'
  return '有改动'
}

async function confirmRollback() {
  if (!selectedId.value) return
  const res = await rollbackVersion(siteId.value, selectedId.value)
  result.value = res.message
  confirmOpen.value = false
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <button type="button" class="btn btn-default btn-sm" @click="router.push('/sites')">← 我的站点</button>
      <h3>{{ site?.name || '站点' }} · 版本</h3>
      <span v-if="site?.status === 'online'" class="badge b-ok">线上</span>
      <div style="flex:1;" />
    </div>
    <p class="muted" style="margin-bottom:16px;">
      版本是本机快照目录。对照给 AI 看差异；回滚是拷贝快照，不会让 AI 重写代码。新闻和图片不进版本。本页为 stub。
    </p>
    <p v-if="result" class="ai-live" style="margin-bottom:14px;">{{ result }}</p>

    <div v-if="!versions.length" class="card empty">该站点还没有上线版本。</div>
    <div v-else class="cols">
      <div class="card list">
        <button
          v-for="v in versions"
          :key="v.id"
          type="button"
          class="ver"
          :class="{ on: selectedId === v.id }"
          @click="selectedId = v.id"
        >
          <div class="ver-top">
            <strong>{{ v.label }}</strong>
            <span v-if="v.current" class="badge b-ok">当前线上</span>
          </div>
          <div class="muted">{{ v.at }} · {{ v.note }}</div>
          <div class="muted" style="margin-top:4px;">{{ v.pathHint }}</div>
        </button>
      </div>
      <div class="right">
        <div class="cmp">
          <button type="button" class="btn btn-sm" :class="compare === 'local-online' ? 'btn-primary' : 'btn-default'" @click="compare = 'local-online'">本机 vs 线上</button>
          <button type="button" class="btn btn-sm" :class="compare === 'snap-online' ? 'btn-primary' : 'btn-default'" @click="compare = 'snap-online'">此版本 vs 线上</button>
          <button type="button" class="btn btn-sm" :class="compare === 'snap-local' ? 'btn-primary' : 'btn-default'" @click="compare = 'snap-local'">此版本 vs 本机</button>
        </div>
        <div class="ai-live" style="margin-bottom:12px;"><span class="pulse" />{{ aiNote }}</div>
        <table class="tbl">
          <thead>
            <tr><th>文件</th><th>变化</th><th>说明</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.file">
              <td class="mono">{{ r.file }}</td>
              <td>
                <span class="badge" :class="r.change === 'added' ? 'b-ok' : 'b-warn'">{{ changeLabel(r.change) }}</span>
              </td>
              <td class="muted">{{ r.vs }}</td>
            </tr>
          </tbody>
        </table>
        <div class="actions">
          <button
            type="button"
            class="btn btn-primary"
            :disabled="!selected || selected.current"
            @click="confirmOpen = true"
          >回滚到 {{ selected?.label || '' }}</button>
          <span class="muted">当前线上这一版不能再回滚到自己。点确认后仍不写盘。</span>
        </div>
      </div>
    </div>

    <div v-if="confirmOpen" class="mask" @click.self="confirmOpen = false">
      <div class="card dlg">
        <h4 class="sec-title" style="margin-bottom:8px;">确认回滚？</h4>
        <p class="muted" style="margin-bottom:14px;">
          将用本机快照 {{ selected?.label }}（{{ selected?.at }}）覆盖程序文件，再等你确认发布到线上。
          网站后台里的文章、图片不会回退。stub：现在不会真的覆盖。
        </p>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" class="btn btn-default" @click="confirmOpen = false">取消</button>
          <button type="button" class="btn btn-primary" @click="confirmRollback">确认回滚</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.page{padding:24px 26px;position:relative;height:100%;overflow:auto;}
.page-head{display:flex;align-items:center;gap:12px;margin-bottom:8px;padding-right:138px;}
.page-head h3{font-size:18px;}
.cols{display:grid;grid-template-columns:280px 1fr;gap:16px;align-items:start;}
.list{padding:8px;}
.ver{
  display:block;width:100%;text-align:left;border:none;background:transparent;padding:12px;border-radius:8px;
  cursor:pointer;font-family:inherit;margin-bottom:4px;
}
.ver.on{background:var(--brand-soft);}
.ver-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;}
.right{min-width:0;}
.cmp{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;}
.mono{font-family:Consolas,Menlo,monospace;font-size:12px;}
.actions{margin-top:16px;display:flex;align-items:center;gap:12px;}
.empty{padding:28px;text-align:center;color:var(--muted);}
.mask{
  position:fixed;inset:0;background:rgba(20,30,50,.28);display:flex;align-items:center;justify-content:center;z-index:20;
}
.dlg{width:420px;padding:22px;}
</style>
