<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { filterDeployServers, type DeployServer } from '@/components/build/deploy-servers'
import LocalIpBar from '@/components/server/LocalIpBar.vue'
import * as serverApi from '@/api/server'

const PAGE_SIZE = 15

type StatusFilter = 'all' | DeployServer['status']

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'ok', label: '连接正常' },
  { id: 'offline', label: '连接异常' }
]

const servers = ref<DeployServer[]>([])
const q = ref('')
const statusFilter = ref<StatusFilter>('all')
const page = ref(1)
const hint = ref('')
const saving = ref(false)
const testingId = ref<string | null>(null)

const modalOpen = ref(false)
const formMode = ref<'add' | 'edit'>('add')
const editingId = ref<string | null>(null)
const formPrompt = ref('')
const formName = ref('')

const searchMatched = computed(() => filterDeployServers(q.value, servers.value))

const filterCounts = computed(() => ({
  all: searchMatched.value.length,
  ok: searchMatched.value.filter((s) => s.status === 'ok').length,
  offline: searchMatched.value.filter((s) => s.status === 'offline').length
}))

const filtered = computed(() => {
  if (statusFilter.value === 'all') return searchMatched.value
  return searchMatched.value.filter((s) => s.status === statusFilter.value)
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

async function reload() {
  try {
    servers.value = await serverApi.listServers()
  } catch (error) {
    hint.value = error instanceof Error ? error.message : '读取服务器失败'
  }
}

function goPage(n: number) {
  if (n < 1 || n > totalPages.value) return
  page.value = n
}

async function testConnection(srv: DeployServer) {
  testingId.value = srv.id
  hint.value = ''
  try {
    const next = await serverApi.testServer(srv.id)
    servers.value = servers.value.map((row) => (row.id === next.id ? next : row))
  } catch (error) {
    hint.value = error instanceof Error ? error.message : '测试连接失败'
  } finally {
    testingId.value = null
  }
}

function resetForm() {
  formPrompt.value = ''
  formName.value = ''
  editingId.value = null
}

function openAddModal() {
  formMode.value = 'add'
  resetForm()
  modalOpen.value = true
}

function editServer(srv: DeployServer) {
  formMode.value = 'edit'
  editingId.value = srv.id
  formPrompt.value = ''
  formName.value = srv.name
  modalOpen.value = true
}

function closeModal() {
  modalOpen.value = false
}

async function removeServer(srv: DeployServer) {
  try {
    servers.value = await serverApi.removeServer(srv.id)
  } catch (error) {
    hint.value = error instanceof Error ? error.message : '删除失败'
  }
}

async function saveServer() {
  saving.value = true
  hint.value = ''
  try {
    await serverApi.saveServer({
      id: formMode.value === 'edit' ? editingId.value || undefined : undefined,
      name: formName.value,
      prompt: formPrompt.value
    })
    await reload()
    closeModal()
  } catch (error) {
    hint.value = error instanceof Error ? error.message : '保存失败'
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void reload()
})
</script>

<template>
  <div class="page">
    <div class="page-body thin-scroll">
      <div class="page-inner">
        <div class="toolbar">
          <label class="search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3-3"/></svg>
            <input v-model="q" class="input" placeholder="搜索服务器名称或 MCP 地址" />
          </label>
        </div>

        <div class="filter-row">
          <div class="filter-chips" role="tablist" aria-label="服务器筛选">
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
          <button type="button" class="btn btn-primary add-btn" @click="openAddModal">+ 添加服务器</button>
        </div>

        <LocalIpBar />

        <p v-if="hint" class="ai-live hint">{{ hint }}</p>

        <div class="card table-wrap">
          <table class="tbl srv-tbl">
            <thead>
              <tr>
                <th>服务器</th>
                <th>MCP 地址</th>
                <th>状态</th>
                <th class="col-act">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="srv in paged" :key="srv.id">
                <td>
                  <div class="name-cell">
                    <span class="srv-ic" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="7" rx="1"/><rect x="2" y="14" width="20" height="7" rx="1"/></svg>
                    </span>
                    <strong>{{ srv.name }}</strong>
                  </div>
                </td>
                <td><span class="host">{{ srv.host }}</span></td>
                <td>
                  <span class="badge" :class="srv.status === 'ok' ? 'b-ok' : 'b-gray'">{{ srv.statusLabel }}</span>
                  <p v-if="srv.detail" class="status-detail">{{ srv.detail }}</p>
                </td>
                <td class="col-act">
                  <div class="row-actions">
                    <button type="button" class="act-btn" title="编辑" @click="editServer(srv)">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L8 18l-4 1 1-4 11.5-11.5z"/></svg>
                    </button>
                    <button type="button" class="act-btn danger" title="删除" @click="removeServer(srv)">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M9 7V5h6v2m-7 0v12h8V7"/></svg>
                    </button>
                    <button type="button" class="btn btn-default btn-sm" :disabled="testingId === srv.id" @click="testConnection(srv)">
                      {{ testingId === srv.id ? '测试中…' : '测试连接' }}
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-if="!filtered.length" class="muted empty">还没有服务器。点右上角添加宝塔 MCP。</p>
        </div>
      </div>
    </div>

    <nav v-if="filtered.length > PAGE_SIZE" class="pager" aria-label="服务器分页">
      <div class="pager-track">
        <span class="pager-meta">共 {{ filtered.length }} 台 · 第 {{ page }} / {{ totalPages }} 页</span>
        <span class="pager-divider" aria-hidden="true" />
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

    <Teleport to="body">
      <div v-if="modalOpen" class="srv-modal-mask" @click.self="closeModal">
        <div class="srv-modal" role="dialog" aria-modal="true" :aria-label="formMode === 'add' ? '添加服务器' : '编辑服务器'">
          <header class="srv-modal-head">
            <h4 class="sec-title">{{ formMode === 'add' ? '添加服务器' : '编辑服务器' }}</h4>
            <button type="button" class="modal-close" aria-label="关闭" @click="closeModal">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18" stroke-linecap="round"/></svg>
            </button>
          </header>
          <form class="srv-modal-body" @submit.prevent="saveServer">
            <LocalIpBar />
            <div class="fld">
              <label for="srv-prompt">宝塔安装提示词</label>
              <textarea
                id="srv-prompt"
                v-model="formPrompt"
                class="input prompt-box"
                rows="8"
                :placeholder="formMode === 'edit' ? '留空则只改备注并重新测试。要换凭据，把宝塔弹窗里的整段文字贴进来。' : '把宝塔「访问凭证」弹窗里红框中的整段文字贴到这里'"
              />
            </div>
            <div class="fld">
              <label for="srv-name">备注名称</label>
              <input id="srv-name" v-model="formName" class="input" placeholder="选填，例如：官网服务器" />
            </div>
            <p class="muted form-note">粘贴后会自动下载说明、取出地址和令牌，先试内网再试公网。令牌只保存在本机。说明链接大约 10 分钟有效，过期请在宝塔重新生成。</p>
            <div class="form-actions">
              <button type="button" class="btn btn-default" @click="closeModal">取消</button>
              <button type="submit" class="btn btn-primary" :disabled="saving || (formMode === 'add' && !formPrompt.trim())">{{ saving ? '解析并连接中…' : '保存并测试连接' }}</button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.page{
  position:relative;height:100%;min-height:0;display:flex;flex-direction:column;
  padding:8px 0 0;box-sizing:border-box;background:#F7F9FC;
}
.page-body{flex:1;min-height:0;overflow:auto;}
.page-inner{padding:0 28px 76px;}
.hint{margin-bottom:14px;}
.empty{padding:28px 12px;text-align:center;}

.toolbar{
  display:flex;align-items:center;gap:12px;margin-bottom:14px;min-height:32px;
  padding-right:138px;
}
.search{
  display:flex;align-items:center;gap:8px;background:#fff;border:1px solid var(--line);border-radius:22px;
  padding:0 14px;width:min(480px,100%);-webkit-app-region:no-drag;
}
.search svg{width:16px;height:16px;color:var(--muted);flex:0 0 16px;}
.search .input{border:none;padding:9px 0;background:transparent;}

.filter-row{
  display:flex;align-items:center;gap:12px;margin-bottom:16px;width:100%;
}
.filter-chips{display:flex;flex-wrap:wrap;align-items:center;gap:8px;flex:1;min-width:0;}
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
.add-btn{
  margin-left:auto;border-radius:14px;padding:10px 18px;font-weight:600;flex:0 0 auto;white-space:nowrap;
}

.form-note{margin:4px 0 16px;font-size:12px;line-height:1.6;}
.prompt-box{min-height:160px;resize:vertical;line-height:1.55;font-family:inherit;}
.form-actions{display:flex;justify-content:flex-end;gap:10px;}

.srv-modal-mask{
  position:fixed;inset:0;z-index:5000;
  background:rgba(15,23,42,.38);backdrop-filter:blur(4px);
  display:flex;align-items:center;justify-content:center;padding:24px;
  -webkit-app-region:no-drag;
}
.srv-modal{
  width:min(92vw,560px);background:#fff;border:1px solid var(--line);border-radius:14px;
  box-shadow:0 20px 50px rgba(15,23,42,.18);overflow:hidden;
}
.srv-modal-head{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:18px 20px 12px;border-bottom:1px solid var(--line2);
}
.srv-modal-head h4{margin:0;font-size:16px;}
.modal-close{
  width:32px;height:32px;border:none;border-radius:8px;background:transparent;color:var(--muted);
  cursor:pointer;display:flex;align-items:center;justify-content:center;
}
.modal-close svg{width:16px;height:16px;}
.modal-close:hover{background:#F1F4FA;color:var(--text);}
.srv-modal-body{padding:18px 20px 20px;}
.srv-modal-body .fld{margin-bottom:14px;}

.table-wrap{padding:0;overflow:hidden;}
.srv-tbl td,.srv-tbl th{vertical-align:middle;}
.col-act{width:220px;text-align:right;}
.srv-tbl th.col-act,.srv-tbl td.col-act{text-align:right;}
.row-actions{display:inline-flex;align-items:center;justify-content:flex-end;gap:4px;}
.act-btn{
  width:32px;height:32px;border:none;border-radius:8px;background:transparent;color:var(--sub);
  cursor:pointer;display:flex;align-items:center;justify-content:center;font-family:inherit;
  transition:background .15s,color .15s;
}
.act-btn svg{width:16px;height:16px;}
.act-btn:hover{background:#F1F4FA;color:var(--text);}
.act-btn.danger:hover{background:#FEF2F2;color:var(--danger);}
.name-cell{display:flex;align-items:center;gap:10px;min-width:0;}
.name-cell strong{font-size:13px;font-weight:600;}
.srv-ic{
  width:32px;height:32px;border-radius:8px;background:var(--brand-soft);color:var(--brand-deep);
  display:flex;align-items:center;justify-content:center;flex:0 0 32px;
}
.host{font-size:12px;color:var(--sub);font-family:Consolas,Menlo,monospace;word-break:break-all;}
.status-detail{margin:6px 0 0;font-size:12px;line-height:1.5;color:var(--muted);max-width:280px;}

.pager{
  position:absolute;left:0;right:0;bottom:0;z-index:2;
  display:flex;justify-content:center;padding:12px 28px 16px;
  background:linear-gradient(180deg,rgba(247,249,252,0) 0%,rgba(247,249,252,.78) 38%,rgba(247,249,252,.92) 100%);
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
.pg-nums{display:flex;align-items:center;gap:2px;padding:0 2px;max-width:280px;overflow-x:auto;}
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
  cursor:pointer;font-family:inherit;transition:background .15s,color .15s;flex:0 0 auto;
}
.pg-num:hover:not(.on){background:rgba(243,245,249,.85);color:var(--text);}
.pg-num.on{background:var(--brand);color:#fff;font-weight:600;box-shadow:0 2px 8px rgba(46,107,230,.28);}
</style>
